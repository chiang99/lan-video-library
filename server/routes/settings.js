const express = require('express');
const fs = require('fs');
const os = require('os');
const config = require('../config');
const { authenticate, requireAdmin } = require('../lib/auth');
const settingsStore = require('../lib/settings');
const filterOptions = require('../lib/filterOptions');
const { getDailyGreeting } = require('../lib/dailyGreeting');
const { toolStatus } = require('../lib/media');

const router = express.Router();

// 只展示常见家庭 / 办公局域网地址，避免把代理虚拟网卡当成访问地址
function isPrivateLanAddress(address) {
  const parts = String(address).split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts;
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

// 首页：本机与局域网访问地址（登录即可读）
router.get('/access-info', authenticate, (req, res) => {
  const addresses = [];
  const seen = new Set();
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets || []) {
      if (net.family !== 'IPv4' || net.internal || !net.address) continue;
      // 排除代理、VPN 与自动分配地址
      if (!isPrivateLanAddress(net.address)) continue;
      if (!seen.has(net.address)) {
        seen.add(net.address);
        addresses.push(net.address);
      }
    }
  }
  res.json({
    localUrl: `http://127.0.0.1:${config.port}`,
    lanUrls: addresses.map((address) => `http://${address}:${config.port}`),
    port: config.port,
    hostname: os.hostname(),
    apiPrefix: config.apiPrefix,
    siteName: settingsStore.getAll().siteName || '片库',
  });
});

// 欢迎首页：网络日期与每日一句（同一日期全站共用一条）
router.get('/daily-greeting', authenticate, async (req, res) => {
  try {
    res.json(await getDailyGreeting());
  } catch (e) {
    res.status(500).json({ message: '暂时无法获取每日问候' });
  }
});

// 查看当前目录设置（登录即可读，便于页面展示）
router.get('/', authenticate, (req, res) => {
  const stored = settingsStore.getAll();
  res.json({
    finalRoot: stored.finalRoot || config.finalRoots.join(';'),
    rawRoot: stored.rawRoot || config.rawRoots.join(';'),
    uploadDir: stored.uploadDir || 'data/uploads',
    siteName: stored.siteName || '片库',
    finalRoots: config.finalRoots,
    rawRoots: config.rawRoots,
    tools: toolStatus(),
  });
});

// 保存目录设置（仅管理员）
router.put('/', authenticate, requireAdmin, (req, res) => {
  const { finalRoot, rawRoot, uploadDir } = req.body || {};
  const stored = settingsStore.getAll();
  const siteName = req.body?.siteName === undefined
    ? (stored.siteName || '片库')
    : String(req.body.siteName || '').trim();
  if (!siteName || Array.from(siteName).length > 12) {
    return res.status(400).json({ message: '片库名称需为 1–12 个字符' });
  }
  const missing = [];
  for (const dir of [...config.parseList(finalRoot || ''), ...config.parseList(rawRoot || '')]) {
    if (dir && !fs.existsSync(dir)) missing.push(dir);
  }
  config.applyRoots({ finalRoot, rawRoot, uploadDir });
  settingsStore.save({ finalRoot, rawRoot, uploadDir, siteName });
  res.json({ message: '系统设置已保存', siteName, missing, finalRoots: config.finalRoots, rawRoots: config.rawRoots });
});

// ---------- 状态筛选设置 ----------
// 当前账号可见的状态筛选项定义 + 本人偏好（排序/隐藏）
router.get('/status-filters', authenticate, (req, res) => {
  res.json(filterOptions.getState(req.user));
});

// 修改“有哪些状态筛选项”（全局，仅管理员）
router.put('/status-filters/options', authenticate, requireAdmin, (req, res) => {
  try {
    const options = filterOptions.saveOptions(req.body?.options);
    res.json({ message: '状态筛选项已保存', options });
  } catch (e) {
    res.status(e.status || 400).json({ message: e.message || '保存失败' });
  }
});

// 保存本账号自己的显示与排序偏好（所有账号各自保存）
router.put('/status-filters/prefs', authenticate, (req, res) => {
  const prefs = filterOptions.savePrefs(req.user.id, req.body || {});
  res.json({ message: '筛选偏好已保存', prefs, options: filterOptions.getOptions() });
});

// ---------- 类目 / 品牌 / 标签 下拉选项 ----------
// 读取全局下拉选项（登录即可读）
router.get('/filter-lists', authenticate, (req, res) => {
  res.json(filterOptions.getListsState(req.user));
});

// 新建/改名/排序/删除某类下拉选项（全局，仅管理员）
router.put('/filter-lists/:kind', authenticate, requireAdmin, (req, res) => {
  try {
    const options = filterOptions.saveList(req.params.kind, req.body?.options);
    res.json({ message: '下拉选项已保存', options });
  } catch (e) {
    res.status(e.status || 400).json({ message: e.message || '保存失败' });
  }
});

module.exports = router;
