const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../db');
const { typeOf, isSupported, extOf } = require('./types');
const { probe, ensurePoster } = require('./media');
const { isPathInside } = require('./pathSafety');
const settingsStore = require('./settings');
const { isNativeCompatible, processPreviewQueue } = require('./preview');

const insertStmt = db.prepare(`
  INSERT INTO materials
    (rel_path, root_index, abs_path, name, ext, type, library, category, brand, status, author, note, source, duration, width, height, size, poster_path, created_at, updated_at)
  VALUES
    (@rel_path, @root_index, @abs_path, @name, @ext, @type, @library, @category, @brand, @status, @author, @note, @source, @duration, @width, @height, @size, @poster_path, datetime('now','localtime'),datetime('now','localtime'))
`);

const SKIP_DIRS = new Set([
  '360RecycleBin', '$RECYCLE.BIN', 'System Volume Information',
  'Program Files', 'Program Files (x86)', 'Windows', 'node_modules',
]);

const findStmt = db.prepare('SELECT id FROM materials WHERE rel_path=? AND root_index=?');
const findByAbsStmt = db.prepare('SELECT id FROM materials WHERE abs_path=?');

function safeResolve(root, rel) {
  const abs = path.resolve(root, rel);
  return isPathInside(root, abs) ? abs : null;
}

// 异步遍历，每次文件系统操作都会让出事件循环，避免大目录扫描卡住整个服务。
async function walk(dir, topRoot, rootIndex, onFile, depth = 0) {
  if (depth > 12) return;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      await walk(abs, topRoot, rootIndex, onFile, depth + 1);
    } else if (isSupported(entry.name)) {
      await onFile(abs, topRoot, rootIndex, entry.name);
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

async function upsertFile(abs, topRoot, rootIndex, fileName, suggestedLibrary) {
  const rel = path.relative(topRoot, abs).replace(/\\/g, '/');
  const type = typeOf(fileName);
  const stat = await fs.promises.stat(abs);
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
  let meta = { duration: 0, width: 0, height: 0, videoCodec: '', audioCodec: '' };
  if (type === 'video') meta = await probe(absPath);
  const poster = await ensurePoster(absPath, id, type);
  const before = db.prepare('SELECT ext, preview_status FROM materials WHERE id=?').get(id) || {};
  let previewStatus = type === 'video' ? (before.preview_status || 'pending') : '';
  if (type === 'video' && isNativeCompatible({ ext: before.ext, ...meta })) previewStatus = 'not_required';
  else if (type === 'video' && !['ready', 'processing'].includes(previewStatus)) previewStatus = 'pending';
  db.prepare(`UPDATE materials SET duration=@d, width=@w, height=@h, poster_path=@p,
    video_codec=@vc, audio_codec=@ac, preview_status=@ps WHERE id=@id`)
    .run({
      id,
      d: meta.duration,
      w: meta.width,
      h: meta.height,
      p: poster,
      vc: meta.videoCodec,
      ac: meta.audioCodec,
      ps: previewStatus,
    });
}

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

function removeMaterial(id) {
  db.prepare('DELETE FROM comments WHERE material_id=?').run(id);
  db.prepare('DELETE FROM material_tags WHERE material_id=?').run(id);
  db.prepare('DELETE FROM materials WHERE id=?').run(id);
}

function removeGenerated(m) {
  for (const rel of [m?.poster_path, m?.preview_path]) {
    if (!rel) continue;
    const abs = path.isAbsolute(rel) ? rel : path.resolve(config.rootDir, rel);
    try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch { /* 忽略缓存清理失败 */ }
  }
}

function hardDeleteMaterial(m) {
  if (!m) return;
  try {
    const allowed = [config.uploadDir, ...config.mediaRoots];
    if (m.abs_path && fs.existsSync(m.abs_path) && allowed.some((root) => isPathInside(root, m.abs_path))) {
      fs.unlinkSync(m.abs_path);
    }
  } catch { /* 文件占用/已删除时忽略，继续清理记录 */ }
  removeGenerated(m);
  db.prepare('DELETE FROM comments WHERE material_id=?').run(m.id);
  db.prepare('DELETE FROM material_tags WHERE material_id=?').run(m.id);
  db.prepare('DELETE FROM material_versions WHERE material_id=?').run(m.id);
  db.prepare('DELETE FROM materials WHERE id=?').run(m.id);
}

// 0 表示永久保留；到期清理仍只发生在管理员扫描或查看回收站时。
function purgeExpiredTrash() {
  const days = settingsStore.getAll().trashRetentionDays;
  if (!days) return 0;
  const expired = db
    .prepare("SELECT * FROM materials WHERE deleted_at IS NOT NULL AND datetime(deleted_at) < datetime('now','localtime', ?)")
    .all(`-${days} days`);
  for (const m of expired) hardDeleteMaterial(m);
  return expired.length;
}

function reconcile() {
  const rows = db.prepare("SELECT id, abs_path, source, root_index, library FROM materials WHERE source='scan'").all();
  for (const r of rows) {
    const idx = resolveRootIndex(r.abs_path);
    if (idx === -1) {
      removeMaterial(r.id);
      continue;
    }
    const lib = idx < config.finalRoots.length ? 'final' : 'raw';
    db.prepare('UPDATE materials SET root_index=@idx, library=@lib WHERE id=@id').run({ idx, lib, id: r.id });
  }
  const groups = db.prepare('SELECT abs_path, GROUP_CONCAT(id) ids FROM materials GROUP BY abs_path HAVING COUNT(*) > 1').all();
  for (const g of groups) {
    const ids = g.ids.split(',').map(Number).sort((a, b) => a - b);
    for (const id of ids.slice(1)) removeMaterial(id);
  }
}

let scanPromise = null;
async function executeScan(scope) {
  try { purgeExpiredTrash(); } catch { /* 忽略清理失败 */ }
  reconcile();
  let scanned = 0;
  const walkGroup = async (roots, offset, library) => {
    for (let idx = 0; idx < roots.length; idx += 1) {
      const root = roots[idx];
      if (!fs.existsSync(root)) continue;
      await walk(root, root, offset + idx, async (abs, topRoot) => {
        await upsertFile(abs, topRoot, offset + idx, path.basename(abs), library);
        scanned += 1;
      });
    }
  };
  if (scope !== 'raw') await walkGroup(config.finalRoots, 0, 'final');
  if (scope !== 'final') await walkGroup(config.rawRoots, config.finalRoots.length, 'raw');
  reconcile();
  return scanned;
}

function runScan(scope) {
  if (scanPromise) return scanPromise;
  scanPromise = executeScan(scope).finally(() => { scanPromise = null; });
  return scanPromise;
}

let enrichPromise = null;
function enrichPending() {
  if (enrichPromise) return enrichPromise;
  enrichPromise = (async () => {
    const pending = db.prepare(`SELECT id, abs_path, type FROM materials
      WHERE deleted_at IS NULL AND (
        (type='video' AND (duration=0 OR poster_path='' OR video_codec=''))
        OR (type='image' AND poster_path='')
      )`).all();
    const CONCURRENCY = 2;
    let idx = 0;
    let done = 0;
    const worker = async () => {
      while (idx < pending.length) {
        const m = pending[idx++];
        try {
          await enrich(m.id, m.abs_path, m.type);
          done += 1;
        } catch { /* 单个失败不阻断 */ }
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    return { done, total: pending.length };
  })().finally(() => { enrichPromise = null; });
  return enrichPromise;
}

let lastJob = null;
function getScanStatus() {
  if (!lastJob) return { id: 0, status: 'idle', scanned: 0 };
  const { promise, ...publicJob } = lastJob;
  return publicJob;
}

function startScan(scope) {
  if (lastJob && ['running', 'enriching', 'preview'].includes(lastJob.status)) return getScanStatus();
  const job = {
    id: Date.now(), scope: scope || 'all', status: 'running', scanned: 0,
    startedAt: new Date().toISOString(), finishedAt: null, error: '', enrich: null, preview: null,
  };
  lastJob = job;
  job.promise = (async () => {
    try {
      // executeScan 内部更新同一个任务对象，便于前端看到实时数量。
      const originalExecute = executeScan(scope);
      job.scanned = await originalExecute;
      job.status = 'enriching';
      job.enrich = await enrichPending();
      job.status = 'preview';
      job.preview = await processPreviewQueue();
      job.status = 'done';
    } catch (e) {
      job.status = 'error';
      job.error = e.message || '扫描失败';
      console.error('[scan] 后台扫描失败:', e);
    } finally {
      job.finishedAt = new Date().toISOString();
    }
  })();
  return getScanStatus();
}

module.exports = {
  runScan, startScan, getScanStatus, upsertFile, enrich, enrichPending,
  safeResolve, hardDeleteMaterial, purgeExpiredTrash, config,
};
