const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');

function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role, name: user.display_name, tv: user.token_version || 0 },
    config.jwtSecret,
    { expiresIn: config.jwtExpires }
  );
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = (header.startsWith('Bearer ') ? header.slice(7) : null) || req.query.token;
  if (!token) return res.status(401).json({ message: '未登录' });
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = db.prepare("SELECT id, username, role, display_name, status, token_version FROM users WHERE id = ?").get(payload.id);
    if (!user || user.status !== 'active' || Number(payload.tv) !== Number(user.token_version)) {
      return res.status(401).json({ message: '账号状态或登录凭据已变更，请重新登录' });
    }
    req.user = {
      ...payload,
      role: user.role,
      name: user.display_name || user.username,
      tv: user.token_version,
    };
    next();
  } catch {
    return res.status(401).json({ message: '登录已失效，请重新登录' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ message: '需要管理员权限' });
  }
  next();
}

module.exports = { signToken, authenticate, requireAdmin };
