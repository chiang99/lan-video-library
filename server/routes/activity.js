const express = require('express');
const db = require('../db');
const { authenticate, requireAdmin } = require('../lib/auth');

const router = express.Router();
router.use(authenticate, requireAdmin);

router.get('/', (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize) || 40));
  const action = String(req.query.action || '').trim();
  const search = String(req.query.search || '').trim();
  const where = ['1=1'];
  const params = {};
  if (action) { where.push('action=@action'); params.action = action; }
  if (search) {
    where.push('(username LIKE @search OR material_name LIKE @search OR detail LIKE @search)');
    params.search = `%${search}%`;
  }
  const w = `WHERE ${where.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) c FROM activity_logs ${w}`).get(params).c;
  const items = db.prepare(`SELECT id, username, action, material_id AS materialId,
    material_name AS materialName, detail, created_at AS createdAt
    FROM activity_logs ${w} ORDER BY id DESC LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit: pageSize, offset: (page - 1) * pageSize });
  const actions = db.prepare('SELECT DISTINCT action FROM activity_logs ORDER BY action ASC').all().map((r) => r.action);
  res.json({ total, page, pageSize, items, actions });
});

module.exports = router;
