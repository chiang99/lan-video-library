const express = require('express');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const multer = require('multer');
const { nanoid } = require('nanoid');
const db = require('../db');
const config = require('../config');
const { authenticate } = require('../lib/auth');
const { typeOf, extOf, isSupported } = require('../lib/types');
const { runScan, enrich, enrichPending, safeResolve } = require('../lib/scan');

const router = express.Router();
router.use(authenticate);

// ---------- 工具 ----------
function tagsOf(materialId) {
  return db
    .prepare('SELECT t.name FROM tags t JOIN material_tags mt ON mt.tag_id = t.id WHERE mt.material_id = ?')
    .all(materialId)
    .map((r) => r.name);
}

function serialize(m) {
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
    duration: m.duration,
    width: m.width,
    height: m.height,
    size: m.size,
    sizeText: formatSize(m.size),
    createdAt: m.created_at,
    updatedAt: m.updated_at,
    tags: tagsOf(m.id),
    posterUrl: m.poster_path ? `/api/materials/poster/${m.id}` : '',
    streamUrl: `/api/materials/stream/${m.id}`,
  };
}

function formatSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function resolveAbs(m) {
  let resolved = null;
  if (m.source === 'upload') {
    resolved = safeResolve(config.uploadDir, m.rel_path);
  } else {
    const root = config.mediaRoots[m.root_index] || config.mediaRoots[0];
    resolved = root ? safeResolve(root, m.rel_path) : null;
  }
  if (resolved && fs.existsSync(resolved)) return resolved;
  // 兼容历史记录：直接校验已保存的绝对路径是否落在允许目录内
  if (m.abs_path && fs.existsSync(m.abs_path)) {
    const allowed = [config.uploadDir, ...config.mediaRoots].map((r) => path.resolve(r).toLowerCase());
    const abs = path.resolve(m.abs_path).toLowerCase();
    if (allowed.some((a) => abs.startsWith(a))) return m.abs_path;
  }
  return null;
}

// ---------- 筛选元数据 ----------
router.get('/meta/filters', (req, res) => {
  const col = (c) => db.prepare(`SELECT DISTINCT ${c} AS v FROM materials WHERE ${c} <> '' ORDER BY ${c} ASC`).all().map((r) => r.v);
  res.json({
    types: ['video', 'image', 'audio', 'doc'],
    categories: col('category'),
    brands: col('brand'),
    statuses: ['待审核', '审核通过-待上线', '已上线', '内审驳回-修改中', '广审驳回-修改中', '客审驳回-修改中', '爆量了', '违规封户素材', '放弃测试'],
    authors: col('author'),
    tags: db.prepare('SELECT name FROM tags ORDER BY name ASC').all().map((r) => r.name),
  });
});

// ---------- 列表 ----------
router.get('/', (req, res) => {
  const { type, library, category, brand, status, tag, author, source, search, sort } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 60));
  const where = [];
  const params = {};

  if (type) { where.push('type = @type'); params.type = type; }
  if (library) { where.push('library = @library'); params.library = library; }
  if (category) { where.push('category = @category'); params.category = category; }
  if (brand) { where.push('brand = @brand'); params.brand = brand; }
  if (status) { where.push('status = @status'); params.status = status; }
  if (author) { where.push('author LIKE @author'); params.author = `%${author}%`; }
  if (source) { where.push('source = @source'); params.source = source; }
  if (search) { where.push('(name LIKE @search OR note LIKE @search)'); params.search = `%${search}%`; }

  let tagJoin = '';
  if (tag) {
    tagJoin = 'JOIN material_tags mt ON mt.material_id = materials.id JOIN tags t ON t.id = mt.tag_id AND t.name = @tag';
    params.tag = tag;
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const order = sort === 'name' ? 'ORDER BY name ASC' : 'ORDER BY datetime(created_at) DESC';

  const total = db
    .prepare(`SELECT COUNT(*) AS c FROM materials ${tagJoin} ${whereSql}`)
    .get(params).c;

  const rows = db
    .prepare(
      `SELECT materials.* FROM materials ${tagJoin} ${whereSql} ${order} LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });

  res.json({ total, page, pageSize, items: rows.map(serialize) });
});

// ---------- 详情 ----------
router.get('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m) return res.status(404).json({ message: '素材不存在' });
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

router.put('/:id', (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m) return res.status(404).json({ message: '素材不存在' });
  const { category, brand, status, author, note, tags, library, name } = req.body || {};
  const lib = library === 'final' ? 'final' : library === 'raw' ? 'raw' : m.library;
  const newName = name && String(name).trim() ? String(name).trim() : m.name;
  db.prepare(`UPDATE materials SET name=@name, category=@category, brand=@brand, status=@status, author=@author, note=@note, library=@library, updated_at=datetime('now','localtime') WHERE id=@id`)
    .run({
      id: m.id,
      name: newName,
      category: category ?? m.category,
      brand: brand ?? m.brand,
      status: status ?? m.status,
      author: author ?? m.author,
      note: note ?? m.note,
      library: lib,
    });
  if (Array.isArray(tags)) setTags(m.id, tags);
  res.json({ message: '已保存' });
});

// ---------- 批注 ----------
router.post('/:id/comments', (req, res) => {
  const m = db.prepare('SELECT id FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m) return res.status(404).json({ message: '素材不存在' });
  const { content, timeOffset } = req.body || {};
  if (!content || !String(content).trim()) return res.status(400).json({ message: '批注内容为空' });
  const info = db
    .prepare('INSERT INTO comments (material_id, user_id, author, content, time_offset) VALUES (?,?,?,?,?)')
    .run(m.id, req.user.id, req.user.name || req.user.username, String(content).trim(), Number(timeOffset) || 0);
  res.json({ id: info.lastInsertRowid, message: '已添加批注' });
});

// ---------- 重新扫描目录 ----------
router.post('/scan', (req, res) => {
  const scope = ['final', 'raw'].includes(req.body?.library) ? req.body.library : undefined;
  const scanned = runScan(scope);
  // 后台补全新增/缺失的视频元数据与封面，不阻塞响应
  enrichPending().then(({ done, total }) => {
    console.log(`[scan] 视频元数据富化完成：${done}/${total}`);
  });
  res.json({ message: '扫描完成', scanned, scope: scope || 'all' });
});

// ---------- 上传入库 ----------
const storage = multer.diskStorage({
  destination: () => config.uploadDir,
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
  const rel = path.relative(config.uploadDir, req.file.path).replace(/\\/g, '/');
  const type = typeOf(req.file.originalname);
  const info = db
    .prepare(`INSERT INTO materials (rel_path, root_index, abs_path, name, ext, type, library, source, size, created_at, updated_at)
              VALUES (?,?,?,?,?,?,?,?,datetime('now','localtime'),datetime('now','localtime'))`)
    .run(rel, -1, req.file.path, req.file.originalname, extOf(req.file.originalname), type, type === 'video' ? 'final' : 'raw', 'upload', req.file.size);
  const id = info.lastInsertRowid;
  enrich(id, req.file.path, type).then(() => res.json({ id, message: '上传成功' }));
});

// ---------- 素材本机路径 / 定位文件夹 ----------
function requireMaterial(req, res) {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(req.params.id));
  if (!m) { res.status(404).json({ message: '素材不存在' }); return null; }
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

// 在系统资源管理器中定位该文件（仅后端所在电脑有效）
router.post('/:id/open-folder', (req, res) => {
  const hit = requireMaterial(req, res);
  if (!hit) return;
  try {
    if (process.platform === 'win32') {
      spawn('explorer.exe', [`/select,${hit.abs}`], { detached: true, stdio: 'ignore' });
    } else {
      spawn('xdg-open', [path.dirname(hit.abs)], { detached: true, stdio: 'ignore' });
    }
    res.json({ message: '已打开所在文件夹' });
  } catch (e) {
    res.status(500).json({ message: '打开文件夹失败：' + e.message });
  }
});

// ---------- 视频/图片/音频流式输出 ----------
function sendFile(req, res, m) {
  const abs = resolveAbs(m);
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
