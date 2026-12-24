const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../db');
const { typeOf, isSupported, extOf } = require('./types');
const { probe, ensurePoster } = require('./media');

const insertStmt = db.prepare(`
  INSERT INTO materials
    (rel_path, root_index, abs_path, name, ext, type, library, category, brand, status, author, note, source, duration, width, height, size, poster_path, created_at, updated_at)
  VALUES
    (@rel_path, @root_index, @abs_path, @name, @ext, @type, @library, @category, @brand, @status, @author, @note, @source, @duration, @width, @height, @size, @poster_path, datetime('now','localtime'), datetime('now','localtime'))
`);

// 扫描时跳过的系统/回收站/依赖目录
const SKIP_DIRS = new Set([
  '360RecycleBin', '$RECYCLE.BIN', 'System Volume Information',
  'Program Files', 'Program Files (x86)', 'Windows', 'node_modules',
]);

const findStmt = db.prepare('SELECT id FROM materials WHERE rel_path=? AND root_index=?');
const findByAbsStmt = db.prepare('SELECT id FROM materials WHERE abs_path=?');

function safeResolve(root, rel) {
  const abs = path.resolve(root, rel);
  if (!abs.toLowerCase().startsWith(path.resolve(root).toLowerCase())) {
    return null;
  }
  return abs;
}

function walk(dir, topRoot, rootIndex, onFile, depth = 0) {
  if (depth > 12) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      walk(abs, topRoot, rootIndex, onFile, depth + 1);
    } else if (isSupported(entry.name)) {
      onFile(abs, topRoot, rootIndex, entry.name);
    }
  }
}

const updateByIdStmt = db.prepare(`
  UPDATE materials SET
    rel_path=@rel_path, root_index=@root_index, abs_path=@abs_path,
    name=@name, ext=@ext, type=@type, size=@size, library=@library,
    updated_at=datetime('now','localtime')
  WHERE id=@id
`);

function upsertFile(abs, topRoot, rootIndex, fileName, suggestedLibrary) {
  const rel = path.relative(topRoot, abs).replace(/\\/g, '/');
  const type = typeOf(fileName);
  const stat = fs.statSync(abs);
  // 先按绝对路径命中（兼容目录根调整后相对路径变化），再按 相对路径+根索引 命中
  const existing = findByAbsStmt.get(abs) || findStmt.get(rel, rootIndex);
  const row = {
    rel_path: rel,
    root_index: rootIndex,
    abs_path: abs,
    name: fileName,
    ext: extOf(fileName),
    type,
    library: suggestedLibrary || 'raw',
    category: '',
    brand: '',
    status: '待审核',
    author: '',
    note: '',
    source: 'scan',
    duration: 0,
    width: 0,
    height: 0,
    size: stat.size,
    poster_path: '',
  };
  if (existing) {
    updateByIdStmt.run({ ...row, id: existing.id });
    return existing.id;
  }
  const info = insertStmt.run(row);
  return info.lastInsertRowid;
}

async function enrich(id, absPath, type) {
  let meta = { duration: 0, width: 0, height: 0 };
  if (type === 'video') meta = await probe(absPath);
  const poster = await ensurePoster(absPath, id, type);
  db.prepare('UPDATE materials SET duration=@d, width=@w, height=@h, poster_path=@p WHERE id=@id')
    .run({ id, d: meta.duration, w: meta.width, h: meta.height, p: poster });
}

// 计算文件落在当前配置的哪个根目录，返回 root_index；不在任何根目录返回 -1
function resolveRootIndex(absPath) {
  const roots = [...config.finalRoots, ...config.rawRoots];
  const lower = path.resolve(absPath).toLowerCase();
  let best = -1;
  let bestLen = -1;
  roots.forEach((r, i) => {
    const rr = path.resolve(r).toLowerCase();
    if (lower === rr || lower.startsWith(rr + path.sep)) {
      if (rr.length > bestLen) { best = i; bestLen = rr.length; }
    }
  });
  return best;
}

// 删除一条记录及其关联（批注 / 标签）
function removeMaterial(id) {
  db.prepare('DELETE FROM comments WHERE material_id=?').run(id);
  db.prepare('DELETE FROM material_tags WHERE material_id=?').run(id);
  db.prepare('DELETE FROM materials WHERE id=?').run(id);
}

// 彻底删除：磁盘文件 + 封面 + 关联记录（回收站清理 / 彻底删除时使用）
function hardDeleteMaterial(m) {
  if (!m) return;
  try {
    if (m.abs_path && fs.existsSync(m.abs_path)) fs.unlinkSync(m.abs_path);
  } catch { /* 文件占用/已删除时忽略，继续清理记录 */ }
  if (m.poster_path) {
    const posterAbs = path.join(config.rootDir, m.poster_path);
    try { if (fs.existsSync(posterAbs)) fs.unlinkSync(posterAbs); } catch { /* 忽略 */ }
  }
  db.prepare('DELETE FROM comments WHERE material_id=?').run(m.id);
  db.prepare('DELETE FROM material_tags WHERE material_id=?').run(m.id);
  db.prepare('DELETE FROM material_versions WHERE material_id=?').run(m.id);
  db.prepare('DELETE FROM materials WHERE id=?').run(m.id);
}

// 回收站保留 7 天，过期自动彻底清理
function purgeExpiredTrash() {
  const expired = db
    .prepare("SELECT * FROM materials WHERE deleted_at IS NOT NULL AND datetime(deleted_at) < datetime('now','localtime','-7 days')")
    .all();
  for (const m of expired) hardDeleteMaterial(m);
  return expired.length;
}

// 扫描后对账：清理已不在当前配置目录下的旧记录，按物理文件去重，重算 root_index 并按目录归属对应库
function reconcile() {
  const rows = db.prepare("SELECT id, abs_path, source, root_index, library FROM materials WHERE source='scan'").all();
  for (const r of rows) {
    const idx = resolveRootIndex(r.abs_path);
    if (idx === -1) {
      removeMaterial(r.id);
      continue;
    }
    const lib = idx < config.finalRoots.length ? 'final' : 'raw';
    db.prepare('UPDATE materials SET root_index=@idx, library=@lib WHERE id=@id')
      .run({ idx, lib, id: r.id });
  }
  // 同一物理文件只保留 id 最小的一条，删除残留重复行
  const groups = db
    .prepare('SELECT abs_path, GROUP_CONCAT(id) ids FROM materials GROUP BY abs_path HAVING COUNT(*) > 1')
    .all();
  for (const g of groups) {
    const ids = g.ids.split(',').map(Number).sort((a, b) => a - b);
    for (const id of ids.slice(1)) removeMaterial(id);
  }
}

function runScan(scope) {
  // 清理回收站中超过 7 天的过期记录，再做对账
  try { purgeExpiredTrash(); } catch { /* 忽略清理失败 */ }
  reconcile();
  let scanned = 0;
  const walkGroup = (roots, offset, library) => {
    roots.forEach((root, idx) => {
      if (!fs.existsSync(root)) return;
      const rootIndex = offset + idx;
      walk(root, root, rootIndex, (abs, topRoot) => {
        upsertFile(abs, topRoot, rootIndex, path.basename(abs), library);
        scanned += 1;
      });
    });
  };
  if (scope !== 'raw') walkGroup(config.finalRoots, 0, 'final');
  // 素材目录扫描到的素材归入素材库（raw），成片目录归入成片库（final）
  if (scope !== 'final') walkGroup(config.rawRoots, config.finalRoots.length, 'raw');
  reconcile();
  return scanned;
}

// 后台补全所有尚未探测时长/封面的视频，返回 { done, total }
async function enrichPending() {
  const pending = db
    .prepare(
      `SELECT id, abs_path, type FROM materials
       WHERE deleted_at IS NULL
         AND ((type = 'video' AND duration = 0)
          OR (type = 'video' AND poster_path = ''))`
    )
    .all();
  const CONCURRENCY = 4;
  let idx = 0;
  let done = 0;
  const worker = async () => {
    while (idx < pending.length) {
      const m = pending[idx++];
      try {
        await enrich(m.id, m.abs_path, m.type);
        done += 1;
      } catch {
        // 单个失败不阻断
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { done, total: pending.length };
}

module.exports = { runScan, upsertFile, enrich, enrichPending, safeResolve, hardDeleteMaterial, purgeExpiredTrash, config };
