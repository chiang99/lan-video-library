const fs = require('fs');
const path = require('path');
const db = require('../db');
const config = require('../config');
const { isPathInside } = require('./pathSafety');

const KEEP = 14;
let timer = null;

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function prune() {
  const files = fs.readdirSync(config.backupDir)
    .filter((name) => /^(auto|manual)-\d{8}-\d{6}(-\d+)?\.sqlite$/.test(name))
    .map((name) => ({ name, file: path.join(config.backupDir, name), mtime: fs.statSync(path.join(config.backupDir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const item of files.slice(KEEP)) {
    try { fs.unlinkSync(item.file); } catch { /* 保留清理失败的旧备份 */ }
  }
}

async function createBackup(kind = 'manual') {
  fs.mkdirSync(config.backupDir, { recursive: true });
  const prefix = kind === 'auto' ? 'auto' : 'manual';
  const base = `${prefix}-${stamp()}`;
  let file = path.join(config.backupDir, `${base}.sqlite`);
  let n = 1;
  while (fs.existsSync(file)) file = path.join(config.backupDir, `${base}-${n++}.sqlite`);
  await db.backup(file);
  prune();
  const stat = fs.statSync(file);
  return { name: path.basename(file), size: stat.size, createdAt: stat.mtime.toISOString() };
}

function listBackups() {
  if (!fs.existsSync(config.backupDir)) return [];
  return fs.readdirSync(config.backupDir)
    .filter((name) => /^[a-z0-9-]+\.sqlite$/i.test(name))
    .map((name) => {
      const stat = fs.statSync(path.join(config.backupDir, name));
      return { name, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function resolveBackup(name) {
  const file = path.resolve(config.backupDir, String(name || ''));
  if (!isPathInside(config.backupDir, file) || !/^[a-z0-9-]+\.sqlite$/i.test(path.basename(file)) || !fs.existsSync(file)) return null;
  return file;
}

async function backupIfDue() {
  const latest = listBackups().find((b) => b.name.startsWith('auto-'));
  if (latest && Date.now() - new Date(latest.createdAt).getTime() <= 20 * 3600 * 1000) return;
  try {
    const backup = await createBackup('auto');
    console.log(`[backup] 自动数据库备份完成: ${backup.name}`);
  } catch (e) {
    console.error('[backup] 自动数据库备份失败:', e.message);
  }
}

async function startAutomaticBackup() {
  await backupIfDue();
  if (!timer) {
    // 每 6 小时检查一次，但仅在上次自动备份超过 20 小时后才创建，约每天一份。
    timer = setInterval(backupIfDue, 6 * 3600 * 1000);
    timer.unref();
  }
}

module.exports = { createBackup, listBackups, resolveBackup, startAutomaticBackup };
