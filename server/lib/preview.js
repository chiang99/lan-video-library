const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const db = require('../db');
const config = require('../config');
const { resolveTool } = require('./media');
const { isPathInside } = require('./pathSafety');
const { isNativeCompatible } = require('./previewUtils');

const execFileAsync = util.promisify(execFile);
const active = new Set();
let queuePromise = null;

function sourceFile(m) {
  if (!m?.abs_path || !fs.existsSync(m.abs_path)) return null;
  const allowed = [config.uploadDir, ...config.mediaRoots];
  return allowed.some((root) => isPathInside(root, m.abs_path)) ? m.abs_path : null;
}

async function ensurePreview(id) {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(Number(id));
  if (!m || m.type !== 'video') return { status: 'not_required' };
  if (isNativeCompatible(m)) {
    db.prepare("UPDATE materials SET preview_status='not_required', preview_error='' WHERE id=?").run(m.id);
    return { status: 'not_required' };
  }
  if (m.preview_status === 'ready' && m.preview_path) {
    const existing = path.isAbsolute(m.preview_path) ? m.preview_path : path.resolve(config.rootDir, m.preview_path);
    if (isPathInside(config.previewDir, existing) && fs.existsSync(existing)) return { status: 'ready', path: existing };
  }
  if (active.has(m.id)) return { status: 'processing' };
  const abs = sourceFile(m);
  const ffmpeg = resolveTool(config.ffmpeg);
  if (!abs || !ffmpeg) {
    const message = !abs ? '原始文件不存在或已移动' : '未找到 FFmpeg，无法生成兼容预览';
    db.prepare("UPDATE materials SET preview_status='failed', preview_error=? WHERE id=?").run(message, m.id);
    return { status: 'failed', message };
  }

  active.add(m.id);
  fs.mkdirSync(config.previewDir, { recursive: true });
  const finalFile = path.join(config.previewDir, `${m.id}.mp4`);
  const tempFile = path.join(config.previewDir, `${m.id}.building.mp4`);
  db.prepare("UPDATE materials SET preview_status='processing', preview_error='' WHERE id=?").run(m.id);
  try {
    await execFileAsync(ffmpeg, [
      '-y', '-i', abs,
      '-map', '0:v:0', '-map', '0:a?',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23',
      '-c:a', 'aac', '-movflags', '+faststart', tempFile,
    ], { timeout: 30 * 60 * 1000, maxBuffer: 1024 * 1024 });
    if (!fs.existsSync(tempFile) || fs.statSync(tempFile).size === 0) throw new Error('生成的预览文件为空');
    fs.renameSync(tempFile, finalFile);
    const rel = path.relative(config.rootDir, finalFile).replace(/\\/g, '/');
    db.prepare("UPDATE materials SET preview_path=?, preview_status='ready', preview_error='' WHERE id=?").run(rel, m.id);
    return { status: 'ready', path: finalFile };
  } catch (e) {
    try { if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile); } catch { /* 忽略临时文件清理失败 */ }
    const message = String(e.message || '兼容预览生成失败').slice(0, 500);
    db.prepare("UPDATE materials SET preview_status='failed', preview_error=? WHERE id=?").run(message, m.id);
    return { status: 'failed', message };
  } finally {
    active.delete(m.id);
  }
}

function requestPreview(id) {
  const m = db.prepare('SELECT id, type FROM materials WHERE id=?').get(Number(id));
  if (!m || m.type !== 'video') return Promise.resolve({ status: 'not_required' });
  db.prepare("UPDATE materials SET preview_status='pending', preview_error='' WHERE id=? AND preview_status<>'ready'").run(m.id);
  return ensurePreview(m.id);
}

function processPreviewQueue() {
  if (queuePromise) return queuePromise;
  queuePromise = (async () => {
    const rows = db.prepare("SELECT id FROM materials WHERE type='video' AND deleted_at IS NULL AND preview_status IN ('', 'pending') ORDER BY id ASC").all();
    let done = 0;
    for (const row of rows) {
      const result = await ensurePreview(row.id);
      if (result.status === 'ready' || result.status === 'not_required') done += 1;
    }
    return { done, total: rows.length };
  })().finally(() => { queuePromise = null; });
  return queuePromise;
}

module.exports = { ensurePreview, requestPreview, processPreviewQueue, isNativeCompatible };
