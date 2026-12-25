const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const config = require('./config');

const authRouter = require('./routes/auth');
const accountsRouter = require('./routes/accounts');
const materialsRouter = require('./routes/materials');
const settingsRouter = require('./routes/settings');
const activityRouter = require('./routes/activity');
const settingsStore = require('./lib/settings');

// 读取后台保存的目录设置，覆盖 .env 默认值。
const stored = settingsStore.getAll();
config.applyRoots({
  finalRoot: stored.finalRoot || undefined,
  rawRoot: stored.rawRoot || undefined,
  uploadDir: stored.uploadDir || undefined,
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.get(`${config.apiPrefix}/health`, (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use(`${config.apiPrefix}/auth`, authRouter);
app.use(`${config.apiPrefix}/accounts`, accountsRouter);
app.use(`${config.apiPrefix}/materials`, materialsRouter);
app.use(`${config.apiPrefix}/settings`, settingsRouter);
app.use(`${config.apiPrefix}/activity`, activityRouter);

const distDir = path.join(config.rootDir, 'web', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((err, req, res, next) => {
  const status = Number(err.status || err.statusCode) || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: status >= 500 ? '服务器内部错误' : err.message });
});

module.exports = app;
