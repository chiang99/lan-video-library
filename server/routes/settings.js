const express = require('express');
const fs = require('fs');
const config = require('../config');
const { authenticate, requireAdmin } = require('../lib/auth');
const settingsStore = require('../lib/settings');
const { toolStatus } = require('../lib/media');

const router = express.Router();

// 查看当前目录设置（登录即可读，便于页面展示）
router.get('/', authenticate, (req, res) => {
  const stored = settingsStore.getAll();
  res.json({
    finalRoot: stored.finalRoot || config.finalRoots.join(';'),
    rawRoot: stored.rawRoot || config.rawRoots.join(';'),
    uploadDir: stored.uploadDir || 'data/uploads',
    finalRoots: config.finalRoots,
    rawRoots: config.rawRoots,
    tools: toolStatus(),
  });
});

// 保存目录设置（仅管理员）
router.put('/', authenticate, requireAdmin, (req, res) => {
  const { finalRoot, rawRoot, uploadDir } = req.body || {};
  const missing = [];
  for (const dir of [...config.parseList(finalRoot || ''), ...config.parseList(rawRoot || '')]) {
    if (dir && !fs.existsSync(dir)) missing.push(dir);
  }
  config.applyRoots({ finalRoot, rawRoot, uploadDir });
  settingsStore.save({ finalRoot, rawRoot, uploadDir });
  res.json({ message: '目录设置已保存', missing, finalRoots: config.finalRoots, rawRoots: config.rawRoots });
});

module.exports = router;
