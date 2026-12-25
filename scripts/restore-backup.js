// 离线恢复：先运行 stop.bat 停止服务，再执行 node scripts/restore-backup.js <备份文件名>。
const fs = require('fs');
const path = require('path');
const config = require('../server/config');
const { isPathInside } = require('../server/lib/pathSafety');

const name = String(process.argv[2] || '');
const source = path.resolve(config.backupDir, name);
if (!/^[a-z0-9-]+\.sqlite$/i.test(name) || !isPathInside(config.backupDir, source) || !fs.existsSync(source)) {
  console.error('备份文件不存在。请填写 data/backups 中已有的 .sqlite 文件名。');
  process.exit(1);
}
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const safety = path.join(config.backupDir, `pre-restore-${stamp}.sqlite`);
fs.copyFileSync(config.dbFile, safety);
fs.copyFileSync(source, config.dbFile);
for (const suffix of ['-wal', '-shm']) {
  try { fs.unlinkSync(`${config.dbFile}${suffix}`); } catch { /* 文件不存在 */ }
}
console.log(`恢复完成。原数据库已保存为 ${path.basename(safety)}，现在可重新启动服务。`);
