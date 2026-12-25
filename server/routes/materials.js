const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const multer = require('multer');
const { nanoid } = require('nanoid');
const db = require('../db');
const config = require('../config');
const { authenticate, requireAdmin } = require('../lib/auth');
const activity = require('../lib/activity');
const { isPathInside } = require('../lib/pathSafety');
const settingsStore = require('../lib/settings');
const { typeOf, extOf, isSupported } = require('../lib/types');
const { startScan, getScanStatus, enrich, safeResolve, hardDeleteMaterial, purgeExpiredTrash } = require('../lib/scan');
const { ensurePreview } = require('../lib/preview');

const router = express.Router();
router.use(authenticate);

const STATUSES = [
  '待审核', '审核通过-待上线', '已上线', '内审驳回-修改中', '广审驳回-修改中', '客审驳回-修改中',
  '爆量了', '违规封户素材', '放弃测试',
];

// ---------- 工具 ----------
function tagsOf(materialId) {
  return db
    .prepare('SELECT t.name FROM tags t JOIN material_tags mt ON mt.tag_id = t.id WHERE mt.material_id = ?')
    .all(materialId)
    .map((r) => r.name);
}

function serialize(m, tagMap = null) {
  return {
    id: m.id,
    name: m.name,
    type: m.type,
    ext: m.ext,
    library: m.library || 'raw',
    category: m.category,
    brand: m.brand,
    status: m.status,
    author: m.author,
    note: m.note,
    source: m.source,
    favorite: !!m.favorite,
    duration: m.duration,
    width: m.width,
    height: m.height,
    size: m.size,
    sizeText: formatSize(m.size),
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    tags: tagMap ? (tagMap.get(m.id) || []) : tagsOf(m.id),
    posterUrl: m.poster_path ? `/api/materials/poster/${m.id}` : '',
    streamUrl: `/api/materials/stream/${m.id}`,
    previewUrl: m.preview_status === 'ready' && m.preview_path ? `/api/materials/preview/${m.id}` : '',
    previewStatus: m.preview_status || '',
    previewError: m.preview_error || '',
    videoCodec: m.video_codec || '',
    audioCodec: m.audio_codec || '',
  };
}

function tagsForRows(rows) {
  const map = new Map(rows.map((m) => [m.id, []]));
  if (!rows.length) return map;
  const ph = placeholders(rows.map(() => '?'));
  const records = db.prepare(`SELECT mt.material_id, t.name FROM material_tags mt
    JOIN tags t ON t.id=mt.tag_id WHERE mt.material_id IN (${ph}) ORDER BY t.name ASC`).all(...rows.map((m) => m.id));
  for (const row of records) map.get(row.material_id)?.push(row.name);
  return map;
}

function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

// 按目标库（final=成片库 / raw=素材库）解析对应的扫描根目录与 root_index
function targetRootFor(library) {
  if (library === 'final') {
    const root = config.finalRoots[0];
    if (!root) return { error: '成片库目录未配置，请先在右上角「目录设置」中填写' };
    return { root, rootIndex: 0, library: 'final' };
  }
  if (library === 'raw') {
    const root = config.rawRoots[0];
    if (!root) return { error: '素材库目录未配置，请先在右上角「目录设置」中填写' };
    return { root, rootIndex: config.finalRoots.length, library: 'raw' };
  }
  return { error: '缺少目标库（final / raw）' };
}

// 在目标目录下生成不重名的目标绝对路径
function uniqueDest(root, originalName) {
  const ext = extOf(originalName);
  const base = path.parse(originalName).name;
  let dest = path.join(root, `${base}${ext}`);
  let n = 1;
  while (fs.existsSync(dest)) {
    dest = path.join(root, `${base}_${n}${ext}`);
    n += 1;
  }
  return dest;
}

// 把文件登记进库（上传落地 / 本机移动共用），按绝对路径去重
function recordImported({ abs, root, rootIndex, library, name, type, size }) {
  const rel = path.relative(root, abs).replace(/\\/g, '/');
  const ext = extOf(name);
  const existing = db.prepare('SELECT id FROM materials WHERE abs_path = ?').get(abs);
  const row = {
    rel_path: rel,
    root_index: rootIndex,
    abs_path: abs,
    name,
    ext,
    type,
    library,
    source: 'upload',
    size,
    status: '待审核',
  };
  if (existing) {
    db.prepare(`UPDATE materials SET
      rel_path=@rel_path, root_index=@root_index, abs_path=@abs_path, name=@name,
      ext=@ext, type=@type, library=@library, source=@source, size=@size,
      deleted_at=NULL, updated_at=datetime('now','localtime') WHERE id=@id`)
      .run({ ...row, id: existing.id });
    return existing.id;
  }
  const info = db.prepare(`INSERT INTO materials
      (rel_path, root_index, abs_path, name, ext, type, library, source, size, status, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now','localtime'),datetime('now','localtime'))`)
    .run(rel, rootIndex, abs, name, ext, type, library, 'upload', size, '待审核');
  return info.lastInsertRowid;
}

function resolveAbs(m) {
  let resolved = null;
  // 优先按所属根目录 + 相对路径解析（扫描件与上传入库件都适用）
  if (m.root_index >= 0 && config.mediaRoots[m.root_index]) {
    resolved = safeResolve(config.mediaRoots[m.root_index], m.rel_path);
  }
  // 兼容历史上传件：曾存放在 data/uploads
  if (!resolved) resolved = safeResolve(config.uploadDir, m.rel_path);
  if (resolved && fs.existsSync(resolved)) return resolved;
  // 兼容历史记录：直接校验已保存的绝对路径是否落在允许目录内
  if (m.abs_path && fs.existsSync(m.abs_path)) {
    const allowed = [config.uploadDir, ...config.mediaRoots];
    if (allowed.some((root) => isPathInside(root, m.abs_path))) return m.abs_path;
  }
  return null;
}

// 跨目录/跨盘移动：先试 rename，失败再复制后删除源文件
function moveFile(src, dest) {
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    fs.unlinkSync(src);
  }
}

function parseIds(raw) {
  return [...new Set((Array.isArray(raw) ? raw : []).map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];
}

function placeholders(arr) {
  return arr.map(() => '?').join(',');
}

// ---------- 筛选元数据 ----------
router.get('/meta/filters', (req, res) => {
  const col = (c) => db
    .prepare(`SELECT DISTINCT ${c} AS v FROM materials WHERE deleted_at IS NULL AND ${c} <> '' ORDER BY ${c} ASC`)
    .all()
    .map((r) => r.v);
  res.json({
    types: ['video', 'image', 'audio', 'doc'],
    categories: col('category'),
    brands: col('brand'),
    statuses: STATUSES,
    authors: col('author'),
    tags: db
      .prepare(`SELECT DISTINCT t.name FROM tags t
                JOIN material_tags mt ON mt.tag_id = t.id
                JOIN materials m ON m.id = mt.material_id
                WHERE m.deleted_at IS NULL ORDER BY t.name ASC`)
      .all()
      .map((r) => r.name),
  });
});

// ---------- 概览统计（顶部统计条） ----------
router.get('/stats', (req, res) => {
  const lib = ['final', 'raw'].includes(req.query.library) ? req.query.library : '';
  const where = ['deleted_at IS NULL'];
  const params = {};
  if (lib) { where.push('library = @library'); params.library = lib; }
  const w = `WHERE ${where.join(' AND ')}`;
  const rows = db.prepare(`SELECT status, COUNT(*) AS c FROM materials ${w} GROUP BY status`).all(params);
  const byStatus = {};
  let total = 0;
  for (const r of rows) { byStatus[r.status] = r.c; total += r.c; }
  const sum = (fn) => rows.filter((r) => fn(r.status)).reduce((a, r) => a + r.c, 0);
  const favorite = db.prepare(`SELECT COUNT(*) AS c FROM materials ${w} AND favorite = 1`).get(params).c;
  res.json({
    total,
    favorite,
    groups: {
      pending: sum((s) => s === '待审核'),
      ready: sum((s) => s === '审核通过-待上线'),
      online: sum((s) => s === '已上线'),
      rejected: sum((s) => s.includes('驳回')),
      hot: sum((s) => s === '爆量了'),
      blocked: sum((s) => s === '违规封户素材'),
      dropped: sum((s) => s === '放弃测试'),
    },
    byStatus,
  });
});

// ---------- 回收站（软删除，保留 7 天） ----------
function daysLeft(deletedAt, retentionDays) {
  if (!retentionDays) return null;
  if (!deletedAt) return 0;
  const t = new Date(String(deletedAt).replace(' ', 'T')).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, retentionDays - Math.floor((Date.now() - t) / 86400000));
}

router.get('/trash', (req, res) => {
  purgeExpiredTrash();
  const rows = db.prepare('SELECT * FROM materials WHERE deleted_at IS NOT NULL ORDER BY datetime(deleted_at) DESC, id DESC').all();
  const retentionDays = settingsStore.getAll().trashRetentionDays;
  const tagMap = tagsForRows(rows);
  res.json({
    retentionDays,
    items: rows.map((m) => ({ ...serialize(m, tagMap), deletedAt: m.deleted_at, daysLeft: daysLeft(m.deleted_at, retentionDays) })),
  });
});

router.post('/trash/:id/restore', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || !m.deleted_at) return res.status(404).json({ message: '回收站中没有该素材' });
  db.prepare("UPDATE materials SET deleted_at = NULL, updated_at = datetime('now','localtime') WHERE id = ?").run(m.id);
  activity.record(req, '还原素材', { material: m });
  res.json({ message: '已还原' });
});

router.delete('/trash/:id', requireAdmin, (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || !m.deleted_at) return res.status(404).json({ message: '回收站中没有该素材' });
  hardDeleteMaterial(m);
  activity.record(req, '彻底删除素材', { material: m });
  res.json({ message: '已彻底删除' });
});

// ---------- 批量操作 ----------
router.post('/batch', (req, res) => {
  const ids = parseIds(req.body?.ids);
  const action = String(req.body?.action || '');
  const rawValue = req.body?.value;
  if (!ids.length) return res.status(400).json({ message: '请先选择素材' });
  let updated = 0;
  const run = db.transaction(() => {
    const ph = placeholders(ids);
    if (action === 'status' || action === 'category' || action === 'brand') {
      const value = String(rawValue ?? '').trim();
      if (action === 'status' && !value) throw Object.assign(new Error('状态不能为空'), { status: 400 });
      updated = db
        .prepare(`UPDATE materials SET ${action} = ?, updated_at = datetime('now','localtime') WHERE id IN (${ph}) AND deleted_at IS NULL`)
        .run(value, ...ids).changes;
    } else if (action === 'addTag') {
      const name = String(rawValue ?? '').trim();
      if (!name) throw Object.assign(new Error('标签不能为空'), { status: 400 });
      let tag = db.prepare('SELECT id FROM tags WHERE name = ?').get(name);
      if (!tag) {
        const info = db.prepare('INSERT INTO tags (name, kind) VALUES (?, ?)').run(name, 'public');
        tag = { id: info.lastInsertRowid };
      }
      const ins = db.prepare('INSERT OR IGNORE INTO material_tags (material_id, tag_id) VALUES (?, ?)');
      const upd = db.prepare("UPDATE materials SET updated_at = datetime('now','localtime') WHERE id = ?");
      const exists = db.prepare('SELECT id FROM materials WHERE id = ? AND deleted_at IS NULL');
      for (const id of ids) {
        if (!exists.get(id)) continue;
        ins.run(id, tag.id);
        upd.run(id);
        updated += 1;
      }
    } else if (action === 'delete') {
      updated = db
        .prepare(`UPDATE materials SET deleted_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE id IN (${ph}) AND deleted_at IS NULL`)
        .run(...ids).changes;
    } else {
      throw Object.assign(new Error('不支持的批量操作'), { status: 400 });
    }
  });
  try {
    run();
  } catch (e) {
    return res.status(e.status || 500).json({ message: e.message || '批量操作失败' });
  }
  activity.record(req, '批量操作', { detail: { action, value: action === 'delete' ? '' : String(rawValue ?? ''), count: updated, ids } });
  res.json({ updated, message: `已处理 ${updated} 个素材` });
});

// ---------- 列表 ----------
router.get('/', (req, res) => {
  const { type, library, category, brand, author, source, search, sort } = req.query;
  const statusList = String(req.query.status || '').split(',').map((s) => s.trim()).filter(Boolean);
  const tagList = String(req.query.tag || '').split(',').map((s) => s.trim()).filter(Boolean);
  const favorite = req.query.favorite === '1' || req.query.favorite === 'true';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 60));
  const where = ['materials.deleted_at IS NULL'];
  const params = {};

  if (type) { where.push('materials.type = @type'); params.type = type; }
  if (library) { where.push('materials.library = @library'); params.library = library; }
  if (category) { where.push('materials.category = @category'); params.category = category; }
  if (brand) { where.push('materials.brand = @brand'); params.brand = brand; }
  if (statusList.length) {
    const keys = statusList.map((_, i) => `@st${i}`);
    statusList.forEach((s, i) => { params[`st${i}`] = s; });
    where.push(`materials.status IN (${keys.join(',')})`);
  }
  if (author) { where.push('materials.author LIKE @author'); params.author = `%${author}%`; }
  if (source) { where.push('materials.source = @source'); params.source = source; }
  if (favorite) where.push('materials.favorite = 1');
  if (search) {
    const s = String(search).trim();
    where.push(`(materials.name LIKE @search OR materials.note LIKE @search OR materials.category LIKE @search
      OR materials.brand LIKE @search OR materials.author LIKE @search
      OR CAST(materials.id AS TEXT) = @sid
      OR EXISTS (SELECT 1 FROM material_tags mt JOIN tags t ON t.id = mt.tag_id WHERE mt.material_id = materials.id AND t.name LIKE @search))`);
    params.search = `%${s}%`;
    params.sid = s.replace(/^#/, '');
  }
  if (tagList.length) {
    const keys = tagList.map((_, i) => `@tg${i}`);
    tagList.forEach((t, i) => { params[`tg${i}`] = t; });
    where.push(`EXISTS (SELECT 1 FROM material_tags mt2 JOIN tags t2 ON t2.id = mt2.tag_id WHERE mt2.material_id = materials.id AND t2.name IN (${keys.join(',')}))`);
  }

  const whereSql = `WHERE ${where.join(' AND ')}`;
  const ORDER_MAP = {
    newest: 'ORDER BY datetime(materials.created_at) DESC, materials.id DESC',
    updated: 'ORDER BY datetime(materials.updated_at) DESC, materials.id DESC',
    name: 'ORDER BY materials.name ASC',
    name_desc: 'ORDER BY materials.name DESC',
    size: 'ORDER BY materials.size DESC, materials.id DESC',
    duration: 'ORDER BY materials.duration DESC, materials.id DESC',
    res: 'ORDER BY (materials.width * materials.height) DESC, materials.id DESC',
  };
  const order = ORDER_MAP[sort] || ORDER_MAP.newest;

  const total = db.prepare(`SELECT COUNT(*) AS c FROM materials ${whereSql}`).get(params).c;
  const rows = db
    .prepare(`SELECT materials.* FROM materials ${whereSql} ${order} LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });

  const tagMap = tagsForRows(rows);
  res.json({ total, page, pageSize, items: rows.map((m) => serialize(m, tagMap)) });
});

// ---------- 详情 ----------
router.get('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || m.deleted_at) return res.status(404).json({ message: '素材不存在' });
  const comments = db
    .prepare('SELECT id, author, content, time_offset, created_at FROM comments WHERE material_id = ? ORDER BY id ASC')
    .all(m.id);
  const versions = db
    .prepare('SELECT id, version, rel_path, note, created_at FROM material_versions WHERE material_id = ? ORDER BY version DESC')
    .all(m.id);
  res.json({ ...serialize(m), comments, versions });
});

// ---------- 元数据维护 ----------
function setTags(materialId, names) {
  db.prepare('DELETE FROM material_tags WHERE material_id = ?').run(materialId);
  for (const raw of names || []) {
    const name = String(raw).trim();
    if (!name) continue;
    let tag = db.prepare('SELECT id FROM tags WHERE name = ?').get(name);
    if (!tag) {
      const info = db.prepare('INSERT INTO tags (name, kind) VALUES (?, ?)').run(name, 'public');
      tag = { id: info.lastInsertRowid };
    }
    db.prepare('INSERT OR IGNORE INTO material_tags (material_id, tag_id) VALUES (?, ?)').run(materialId, tag.id);
  }
}

// 名称变化时同步重命名磁盘文件；返回落库用的文件名/相对路径/绝对路径
function renameOnDisk(m, rawName) {
  const abs = resolveAbs(m);
  if (!abs) return { name: rawName, rel: m.rel_path, abs: m.abs_path, ext: extOf(rawName), missing: true };

  const dir = path.dirname(abs);
  const currentExt = (path.extname(abs) || m.ext || '').toLowerCase();
  const base = path.parse(rawName).name.replace(/[.\s]+$/, '');
  if (!base) return { error: '名称不能为空' };
  if (/[<>:"/\\|?*]/.test(base)) return { error: '名称包含非法字符 \\ / : * ? " < > |' };

  let dest = path.join(dir, `${base}${currentExt}`);
  let n = 1;
  while (fs.existsSync(dest) && path.resolve(dest) !== path.resolve(abs)) {
    dest = path.join(dir, `${base}_${n}${currentExt}`);
    n += 1;
  }

  try {
    fs.renameSync(abs, dest);
  } catch (e) {
    return { error: '重命名失败，文件可能正在被占用：' + e.message };
  }

  const fileName = path.basename(dest);
  const relDir = path.dirname(m.rel_path);
  const rel = relDir === '.' ? fileName : path.join(relDir, fileName).replace(/\\/g, '/');
  return { name: fileName, rel, abs: dest, ext: extOf(fileName), missing: false };
}

router.put('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || m.deleted_at) return res.status(404).json({ message: '素材不存在' });
  const { category, brand, status, author, note, tags, library, name } = req.body || {};
  const lib = library === 'final' ? 'final' : library === 'raw' ? 'raw' : m.library;
  const rawName = name && String(name).trim() ? String(name).trim() : '';
  if (req.user.role !== 'admin' && ((rawName && rawName !== m.name) || lib !== m.library)) {
    return res.status(403).json({ message: '重命名文件和跨库移动仅管理员可操作' });
  }

  let record = { name: m.name, rel: m.rel_path, abs: m.abs_path, ext: m.ext };
  if (rawName && rawName !== m.name) {
    const r = renameOnDisk(m, rawName);
    if (r.error) return res.status(400).json({ message: r.error });
    record = r;
  }

  // 切换所属库：把磁盘文件真正移动到目标库的目录，避免重新扫描后被归回原库
  let rootIndex = m.root_index;
  if (lib !== m.library) {
    const target = targetRootFor(lib);
    if (target.error) return res.status(400).json({ message: target.error });
    if (!fs.existsSync(target.root)) fs.mkdirSync(target.root, { recursive: true });
    const absNow = record.abs && fs.existsSync(record.abs) ? record.abs : resolveAbs(m);
    if (!absNow || !fs.existsSync(absNow)) return res.status(400).json({ message: '文件不存在，无法移动所属库' });
    const destAbs = uniqueDest(target.root, path.basename(absNow));
    try {
      moveFile(absNow, destAbs);
    } catch (e) {
      return res.status(500).json({ message: '移动文件失败：' + e.message });
    }
    const rel = path.relative(target.root, destAbs).replace(/\\/g, '/');
    record = { name: path.basename(destAbs), rel, abs: destAbs, ext: extOf(destAbs) };
    rootIndex = target.rootIndex;
  }

  db.prepare(`UPDATE materials SET name=@name, rel_path=@rel, abs_path=@abs, ext=@ext, root_index=@rootIndex, category=@category, brand=@brand, status=@status, author=@author, note=@note, library=@library, updated_at=datetime('now','localtime') WHERE id=@id`)
    .run({
      id: m.id,
      name: record.name,
      rel: record.rel,
      abs: record.abs,
      ext: record.ext,
      rootIndex,
      category: category ?? m.category,
      brand: brand ?? m.brand,
      status: status ?? m.status,
      author: author ?? m.author,
      note: note ?? m.note,
      library: lib,
    });
  if (Array.isArray(tags)) setTags(m.id, tags);
  activity.record(req, lib !== m.library ? '移动素材所属库' : '编辑素材', {
    material: { id: m.id, name: record.name },
    detail: {
      before: { name: m.name, status: m.status, category: m.category, brand: m.brand, library: m.library },
      after: { name: record.name, status: status ?? m.status, category: category ?? m.category, brand: brand ?? m.brand, library: lib },
    },
  });
  res.json({ message: lib !== m.library ? '已保存并移动到目标库' : '已保存', name: record.name, library: lib });
});

// ---------- 收藏 ----------
router.post('/:id/favorite', (req, res) => {
  const m = db.prepare('SELECT id, favorite FROM materials WHERE id = ? AND deleted_at IS NULL').get(Number(req.params.id));
  if (!m) return res.status(404).json({ message: '素材不存在' });
  const value = req.body?.value === undefined ? !m.favorite : !!req.body.value;
  db.prepare('UPDATE materials SET favorite = ? WHERE id = ?').run(value ? 1 : 0, m.id);
  res.json({ favorite: value, message: value ? '已收藏' : '已取消收藏' });
});

// ---------- 批注 ----------
router.post('/:id/comments', (req, res) => {
  const m = db.prepare('SELECT id FROM materials WHERE id = ? AND deleted_at IS NULL').get(Number(req.params.id));
  if (!m) return res.status(404).json({ message: '素材不存在' });
  const { content, timeOffset } = req.body || {};
  if (!content || !String(content).trim()) return res.status(400).json({ message: '批注内容为空' });
  const info = db
    .prepare('INSERT INTO comments (material_id, user_id, author, content, time_offset) VALUES (?,?,?,?,?)')
    .run(m.id, req.user.id, req.user.name || req.user.username, String(content).trim(), Number(timeOffset) || 0);
  activity.record(req, '添加批注', { material: m, detail: { commentId: info.lastInsertRowid, timeOffset: Number(timeOffset) || 0 } });
  res.json({ id: info.lastInsertRowid, message: '已添加批注' });
});

// ---------- 重新扫描目录 ----------
router.post('/scan', requireAdmin, (req, res) => {
  const scope = ['final', 'raw'].includes(req.body?.library) ? req.body.library : undefined;
  const job = startScan(scope);
  activity.record(req, '启动目录扫描', { detail: { scope: scope || 'all', jobId: job.id } });
  res.status(202).json({ message: job.status === 'running' ? '后台扫描已启动' : '扫描任务正在进行', job });
});

router.get('/scan/status', (req, res) => {
  res.json({ job: getScanStatus() });
});

// ---------- 上传入库 ----------
// 先暂存到上传目录，落地后再移入当前视图对应的目标库目录
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, config.uploadDir),
  filename: (req, file, cb) => {
    const ext = extOf(file.originalname);
    cb(null, `${nanoid(12)}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, isSupported(file.originalname)),
});

router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ message: '未收到文件或文件类型不支持' });

  // 查重：未删除素材中已存在同名同大小文件时跳过，避免重复入库
  const dup = db
    .prepare('SELECT id FROM materials WHERE deleted_at IS NULL AND name = ? AND size = ?')
    .get(req.file.originalname, req.file.size);
  if (dup) {
    try { fs.unlinkSync(req.file.path); } catch { /* 忽略 */ }
    return res.status(409).json({ message: `已存在同名同大小素材（ID ${dup.id}），已跳过` });
  }

  const target = targetRootFor(req.body?.library);
  if (target.error) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ message: target.error });
  }
  if (!fs.existsSync(target.root)) fs.mkdirSync(target.root, { recursive: true });

  const destAbs = uniqueDest(target.root, req.file.originalname);
  moveFile(req.file.path, destAbs);

  const type = typeOf(path.basename(destAbs));
  const size = fs.statSync(destAbs).size;
  const id = recordImported({
    abs: destAbs,
    root: target.root,
    rootIndex: target.rootIndex,
    library: target.library,
    name: req.file.originalname,
    type,
    size,
  });
  enrich(id, destAbs, type)
    .then(() => {
      res.json({ id, message: '上传成功，兼容预览将在后台处理' });
      if (type === 'video') ensurePreview(id);
    })
    .catch(() => res.json({ id, message: '上传成功' }));
  activity.record(req, '上传素材', { material: { id, name: req.file.originalname }, detail: { library: target.library, size } });
});

// ---------- 素材本机路径 / 定位文件夹 ----------
function requireMaterial(req, res) {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || m.deleted_at) { res.status(404).json({ message: '素材不存在' }); return null; }
  const abs = resolveAbs(m);
  if (!abs || !fs.existsSync(abs)) { res.status(404).json({ message: '文件不存在或已移动' }); return null; }
  return { m, abs };
}

// 取素材在本机的完整路径（供复制到剪映导入框）
router.get('/:id/path', (req, res) => {
  const hit = requireMaterial(req, res);
  if (!hit) return;
  res.json({ path: hit.abs, name: hit.m.name });
});

// 删除素材：移入回收站（软删除），保留 7 天可还原
router.delete('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || m.deleted_at) return res.status(404).json({ message: '素材不存在' });
  db.prepare("UPDATE materials SET deleted_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE id = ?").run(m.id);
  activity.record(req, '移入回收站', { material: m });
  res.json({ message: '已移入回收站，可在回收站中还原' });
});

// 在系统资源管理器中定位该文件（仅后端所在电脑有效）
router.post('/:id/open-folder', requireAdmin, (req, res) => {
  const hit = requireMaterial(req, res);
  if (!hit) return;
  try {
    if (process.platform === 'win32') {
      spawn('explorer.exe', [`/select,${hit.abs}`], { detached: true, stdio: 'ignore' });
    } else {
      spawn('xdg-open', [path.dirname(hit.abs)], { detached: true, stdio: 'ignore' });
    }
    res.json({ message: '已在服务器上打开所在文件夹' });
  } catch (e) {
    res.status(500).json({ message: '打开文件夹失败：' + e.message });
  }
});

// ---------- 视频/图片/音频流式输出 ----------
function sendFile(req, res, m, absolutePath = null) {
  const abs = absolutePath || resolveAbs(m);
  if (!abs || !fs.existsSync(abs)) return res.status(404).json({ message: '文件不存在或已移动' });
  const stat = fs.statSync(abs);
  const mime = mimeOf(m.type, m.ext);
  const range = reqRange(req);

  if (range) {
    const start = range.start;
    const end = Math.min(range.end, stat.size - 1);
    if (start >= stat.size) return res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
    res.setHeader('Content-Length', end - start + 1);
    res.setHeader('Content-Type', mime);
    fs.createReadStream(abs, { start, end }).pipe(res);
  } else {
    res.status(200);
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Content-Type', mime);
    fs.createReadStream(abs).pipe(res);
  }
}

function reqRange(req) {
  const h = req.headers.range;
  if (!h) return null;
  const match = /bytes=(\d*)-(\d*)/.exec(h);
  if (!match) return null;
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Number(match[2]) : Infinity;
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return { start, end };
}

function mimeOf(type, ext) {
  const map = {
    '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.mkv': 'video/x-matroska', '.avi': 'video/x-msvideo',
    '.flv': 'video/x-flv', '.wmv': 'video/x-ms-wmv', '.m4v': 'video/x-m4v', '.webm': 'video/webm',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac',
  };
  if (type === 'image') return map[ext] || 'image/*';
  if (type === 'audio') return map[ext] || 'audio/*';
  if (type === 'doc') return 'text/plain; charset=utf-8';
  return map[ext] || 'video/mp4';
}

router.get('/stream/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m) return res.status(404).json({ message: '素材不存在' });
  sendFile(req, res, m);
});

// ---------- 浏览器兼容预览 ----------
router.get('/preview/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m || m.preview_status !== 'ready' || !m.preview_path) return res.status(404).json({ message: '兼容预览尚未就绪' });
  const abs = path.isAbsolute(m.preview_path) ? m.preview_path : path.resolve(config.rootDir, m.preview_path);
  if (!isPathInside(config.previewDir, abs) || !fs.existsSync(abs)) return res.status(404).json({ message: '兼容预览文件不存在' });
  sendFile(req, res, { ...m, ext: '.mp4', type: 'video' }, abs);
});

router.post('/:id/preview', requireAdmin, (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id=?').get(Number(req.params.id));
  if (!m || m.type !== 'video') return res.status(404).json({ message: '视频素材不存在' });
  activity.record(req, '重新生成兼容预览', { material: m });
  ensurePreview(m.id);
  res.status(202).json({ message: '兼容预览已在后台开始处理' });
});

// ---------- 封面 ----------
router.get('/poster/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m) return res.status(404).end();
  if (!m.poster_path) return res.status(404).end();
  const abs = path.join(config.rootDir, m.poster_path);
  if (!fs.existsSync(abs)) return res.status(404).end();
  res.setHeader('Content-Type', 'image/jpeg');
  fs.createReadStream(abs).pipe(res);
});

module.exports = router;