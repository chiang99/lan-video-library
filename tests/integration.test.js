const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-integration-'));
process.env.DATA_DIR = path.join(temp, 'data');
process.env.FINAL_ROOT = path.join(temp, 'final');
process.env.RAW_ROOT = path.join(temp, 'raw');
process.env.JWT_SECRET = 'integration-test-secret-with-enough-length';
process.env.ADMIN_USERNAME = 'admin';
process.env.ADMIN_PASSWORD = 'initial-pass';
process.env.FFMPEG_PATH = path.join(temp, 'missing-ffmpeg');
process.env.FFPROBE_PATH = path.join(temp, 'missing-ffprobe');
fs.mkdirSync(process.env.FINAL_ROOT, { recursive: true });
fs.mkdirSync(process.env.RAW_ROOT, { recursive: true });

const app = require('../server/app');
const db = require('../server/db');
const config = require('../server/config');
const { purgeExpiredTrash } = require('../server/lib/scan');

let server;
let base;
async function api(route, { method = 'GET', token = '', body } = {}) {
  const res = await fetch(`${base}/api${route}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty response */ }
  return { status: res.status, data };
}
async function login(username, password) {
  const res = await api('/auth/login', { method: 'POST', body: { username, password } });
  assert.equal(res.status, 200);
  return res.data.token;
}
function insertMaterial({ deletedAt = null, name = 'sample.mp4' } = {}) {
  const abs = path.join(config.finalRoots[0], name);
  fs.writeFileSync(abs, 'temporary test content');
  const info = db.prepare(`INSERT INTO materials
    (rel_path, root_index, abs_path, name, ext, type, library, deleted_at)
    VALUES (?, 0, ?, ?, '.mp4', 'video', 'final', ?)`).run(name, abs, name, deletedAt);
  return { id: Number(info.lastInsertRowid), abs };
}

test('权限、令牌、备份、后台扫描与回收站完整回归', async (t) => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const admin = await login('admin', 'initial-pass');
  assert.equal((await api('/auth/me', { token: admin })).status, 200);
  const created = await api('/accounts/users', {
    method: 'POST', token: admin,
    body: { username: 'editor', password: 'editor-pass', role: 'user', displayName: '编辑' },
  });
  assert.equal(created.status, 200);
  let editor = await login('editor', 'editor-pass');

  assert.equal((await api('/materials/scan', { method: 'POST', token: editor, body: {} })).status, 403);
  assert.equal((await api('/materials/trash/1', { method: 'DELETE', token: editor })).status, 403);
  const material = insertMaterial();
  assert.equal((await api(`/materials/${material.id}`, { method: 'PUT', token: editor, body: { name: 'renamed.mp4' } })).status, 403);
  assert.equal((await api(`/materials/${material.id}`, { method: 'PUT', token: editor, body: { status: '已上线' } })).status, 200);
  assert.equal((await api(`/materials/${material.id}/open-folder`, { method: 'POST', token: editor })).status, 403);

  assert.equal((await api(`/accounts/users/${created.data.id}/reset-password`, {
    method: 'POST', token: admin, body: { password: 'new-editor-pass' },
  })).status, 200);
  assert.equal((await api('/auth/me', { token: editor })).status, 401);
  editor = await login('editor', 'new-editor-pass');
  assert.equal((await api(`/accounts/users/${created.data.id}`, {
    method: 'PUT', token: admin, body: { role: 'user', status: 'disabled', displayName: '编辑' },
  })).status, 200);
  assert.equal((await api('/auth/me', { token: editor })).status, 401);
  assert.equal((await api('/auth/login', { method: 'POST', body: { username: 'editor', password: 'new-editor-pass' } })).status, 401);

  const backup = await api('/settings/backups', { method: 'POST', token: admin });
  assert.equal(backup.status, 200);
  assert.equal(fs.existsSync(path.join(config.backupDir, backup.data.item.name)), true);
  const backups = await api('/settings/backups', { token: admin });
  assert.equal(backups.status, 200);
  assert.ok(backups.data.items.length >= 1);

  assert.equal((await api('/settings', { method: 'PUT', token: admin, body: { siteName: '测试片库', trashRetentionDays: 0 } })).status, 200);
  const retained = insertMaterial({ deletedAt: '2020-01-01 00:00:00', name: 'retained.mp4' });
  assert.equal(purgeExpiredTrash(), 0);
  assert.equal(fs.existsSync(retained.abs), true);
  await api('/settings', { method: 'PUT', token: admin, body: { siteName: '测试片库', trashRetentionDays: 7 } });
  const trash = await api('/materials/trash', { token: admin });
  assert.equal(trash.status, 200);
  assert.equal(fs.existsSync(retained.abs), false);
  assert.equal(db.prepare('SELECT id FROM materials WHERE id=?').get(retained.id), undefined);

  const scan = await api('/materials/scan', { method: 'POST', token: admin, body: {} });
  assert.equal(scan.status, 202);
  let job;
  for (let i = 0; i < 40; i += 1) {
    job = (await api('/materials/scan/status', { token: admin })).data.job;
    if (['done', 'error'].includes(job.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(job.status, 'done');
  assert.ok(job.scanned >= 1);

  const logs = await api('/activity', { token: admin });
  assert.equal(logs.status, 200);
  assert.ok(logs.data.items.some((item) => item.action === '重置账号密码'));
  assert.ok(logs.data.items.some((item) => item.action === '启动目录扫描'));
  assert.equal((await api('/activity', { token: editor })).status, 401);

  // 本机找回工具：默认选择唯一管理员，两次确认新密码。
  const beforeReset = db.prepare("SELECT token_version FROM users WHERE username='admin'").get().token_version;
  const recovery = spawn(process.execPath, [path.join(__dirname, '..', 'scripts', 'reset-admin-password.js')], {
    cwd: path.join(__dirname, '..'), env: process.env, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let recoveryOutput = '';
  let recoveryStage = 0;
  recovery.stdout.on('data', (chunk) => {
    recoveryOutput += chunk.toString();
    if (recoveryStage === 0 && recoveryOutput.includes('请输入账号或序号')) {
      recoveryStage = 1;
      recovery.stdin.write('\n');
    } else if (recoveryStage === 1 && recoveryOutput.includes('请输入新密码')) {
      recoveryStage = 2;
      recovery.stdin.write('recovered-admin-pass\n');
    } else if (recoveryStage === 2 && recoveryOutput.includes('请再次输入新密码')) {
      recoveryStage = 3;
      recovery.stdin.end('recovered-admin-pass\n');
    }
  });
  recovery.stderr.on('data', (chunk) => { recoveryOutput += chunk.toString(); });
  const recoveryCode = await new Promise((resolve) => recovery.once('close', resolve));
  assert.equal(recoveryCode, 0, recoveryOutput);
  assert.match(recoveryOutput, /重置成功/, recoveryOutput);
  const afterReset = db.prepare("SELECT token_version FROM users WHERE username='admin'").get().token_version;
  assert.equal(afterReset, beforeReset + 1);
  assert.equal((await api('/auth/me', { token: admin })).status, 401);
  const recoveredAdmin = await login('admin', 'recovered-admin-pass');
  assert.equal((await api('/auth/me', { token: recoveredAdmin })).status, 200);
});
