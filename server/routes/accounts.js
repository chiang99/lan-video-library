const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { authenticate, requireAdmin } = require('../lib/auth');
const activity = require('../lib/activity');

const router = express.Router();
router.use(authenticate, requireAdmin);

router.get('/users', (req, res) => {
  const rows = db
    .prepare('SELECT id, username, role, display_name, status, created_at, last_login FROM users ORDER BY id ASC')
    .all();
  res.json({ users: rows });
});

router.post('/users', (req, res) => {
  const { username, password, role, displayName, status } = req.body || {};
  if (!username || !/^[a-zA-Z0-9_.-]{3,30}$/.test(username)) {
    return res.status(400).json({ message: '账号需为 3-30 位字母/数字/下划线' });
  }
  if (!password || password.length < 6) return res.status(400).json({ message: '密码至少 6 位' });
  const dup = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (dup) return res.status(409).json({ message: '账号已存在' });

  const hash = bcrypt.hashSync(password, 10);
  const info = db
    .prepare('INSERT INTO users (username, password_hash, role, display_name, status) VALUES (?,?,?,?,?)')
    .run(username, hash, role === 'admin' ? 'admin' : 'user', displayName || username, status || 'active');
  activity.record(req, '新建账号', { detail: { username, role: role === 'admin' ? 'admin' : 'user' } });
  res.json({ id: info.lastInsertRowid, message: '已创建' });
});

router.put('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  const { role, displayName, status } = req.body || {};
  const nextRole = role === 'admin' ? 'admin' : 'user';
  const nextStatus = status || user.status;
  if (id === req.user.id && (nextRole !== 'admin' || nextStatus !== 'active')) {
    return res.status(400).json({ message: '不能禁用当前登录账号或移除自己的管理员角色' });
  }
  const revoke = nextRole !== user.role || nextStatus !== user.status;
  db.prepare(`UPDATE users SET role=?, display_name=?, status=?,
    token_version = token_version + ? WHERE id=?`).run(
    nextRole,
    displayName || user.display_name,
    nextStatus,
    revoke ? 1 : 0,
    id
  );
  activity.record(req, '编辑账号', { detail: { username: user.username, status: nextStatus, role: nextRole } });
  res.json({ message: '已更新' });
});

router.post('/users/:id/reset-password', (req, res) => {
  const id = Number(req.params.id);
  const { password } = req.body || {};
  if (!password || password.length < 6) return res.status(400).json({ message: '密码至少 6 位' });
  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ message: '用户不存在' });
  db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?').run(bcrypt.hashSync(password, 10), id);
  activity.record(req, '重置账号密码', { detail: { username: target.username } });
  res.json({ message: '密码已重置，该账号的旧登录已失效' });
});

router.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ message: '不能删除当前登录账号' });
  const count = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND status='active'").get().c;
  const target = db.prepare('SELECT role, username FROM users WHERE id = ?').get(id);
  if (target && target.role === 'admin' && count <= 1) {
    return res.status(400).json({ message: '至少保留一个有效管理员' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  activity.record(req, '删除账号', { detail: { username: target.username } });
  res.json({ message: '已删除，该账号的旧登录已失效' });
});

module.exports = router;
