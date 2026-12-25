const db = require('../db');

const insertStmt = db.prepare(`INSERT INTO activity_logs
  (user_id, username, action, material_id, material_name, detail, ip)
  VALUES (?, ?, ?, ?, ?, ?, ?)`);

// 操作日志失败不影响主业务；detail 仅记录必要的结构化信息，不记录密码或令牌。
function record(req, action, { material = null, detail = '' } = {}) {
  try {
    const text = typeof detail === 'string' ? detail : JSON.stringify(detail);
    insertStmt.run(
      req.user?.id || null,
      req.user?.name || req.user?.displayName || req.user?.username || '',
      action,
      material?.id || null,
      material?.name || '',
      String(text || '').slice(0, 2000),
      String(req.ip || '').slice(0, 100)
    );
  } catch (e) {
    console.warn('[activity] 写入失败:', e.message);
  }
}

module.exports = { record };
