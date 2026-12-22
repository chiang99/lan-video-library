const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { authenticate, requireAdmin } = require('../lib/auth');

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
  res.json({ id: info.lastInsertRowid, message: '已创建' });
});

router.put('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) return res.status(404).json({ message: '用户不存在' });
  const { role, displayName, status } = req.body || {};
  db.prepare('UPDATE users SET role=?, display_name=?, status=? WHERE id=?').run(
    role === 'admin' ? 'admin' : 'user',
    displayName || user.display_name,
    status || user.status,
    id
  );
  res.json({ message: '已更新' });
});

router.post('/users/:id/reset-password', (req, res) => {
  const id = Number(req.params.id);
  const { password } = req.body || {};
  if (!password || password.length < 6) return res.status(400).json({ message: '密码至少 6 位' });
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(password, 10), id);
  res.json({ message: '密码已重置' });
});

router.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ message: '不能删除当前登录账号' });
  const count = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role='admin' AND status='active'").get().c;
  const target = db.prepare('SELECT role FROM users WHERE id = ?').get(id);
  if (target && target.role === 'admin' && count <= 1) {
    return res.status(400).json({ message: '至少保留一个有效管理员' });
  }
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({ message: '已删除' });
});

module.exports = router;
