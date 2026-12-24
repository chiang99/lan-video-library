const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const db = require('./db');

const authRouter = require('./routes/auth');
const accountsRouter = require('./routes/accounts');
const materialsRouter = require('./routes/materials');
const settingsRouter = require('./routes/settings');
const { runScan, enrichPending } = require('./lib/scan');
const settingsStore = require('./lib/settings');
const { toolStatus } = require('./lib/media');

// 读取后台保存的目录设置，覆盖 .env 默认值
(() => {
  const stored = settingsStore.getAll();
  config.applyRoots({
    finalRoot: stored.finalRoot || undefined,
    rawRoot: stored.rawRoot || undefined,
    uploadDir: stored.uploadDir || undefined,
  });
})();

const app = express();

app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

app.get(`${config.apiPrefix}/health`, (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use(`${config.apiPrefix}/auth`, authRouter);
app.use(`${config.apiPrefix}/accounts`, accountsRouter);
app.use(`${config.apiPrefix}/materials`, materialsRouter);
app.use(`${config.apiPrefix}/settings`, settingsRouter);

// 生产环境直接托管前端构建产物
const distDir = path.join(config.rootDir, 'web', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: '服务器内部错误' });
});

app.listen(config.port, config.host, () => {
  console.log(`[lan-video-library] 服务已启动`);
  console.log(`本机访问:   http://127.0.0.1:${config.port}`);
  console.log(`局域网访问: http://${getLanIp()}:${config.port}`);
  console.log(`API 前缀:   ${config.apiPrefix}`);
  console.log(`成片库目录: ${config.finalRoots.join(' ; ') || '（未配置）'}`);
  console.log(`素材库目录: ${config.rawRoots.join(' ; ') || '（未配置）'}`);
  const tools = toolStatus();
  if (tools.ffmpeg && tools.ffprobe) {
    console.log(`[tools] FFmpeg 工具链就绪: ffmpeg=${tools.ffmpegPath} ffprobe=${tools.ffprobePath}`);
  } else {
    console.warn(`[tools] 未检测到完整 FFmpeg 工具链（ffmpeg=${tools.ffmpeg}, ffprobe=${tools.ffprobe}），视频封面/时长/分辨率将不可用；图片可正常查看。可在 .env 配置 FFMPEG_PATH/FFPROBE_PATH 或将便携版放入 runtime/ffmpeg/bin。`);
  }
  // 后台扫描初始目录，不阻塞启动
  setImmediate(async () => {
    try {
      const n = runScan();
      console.log(`[scan] 首次目录扫描完成，入库/命中 ${n} 个素材文件`);
      // 后台批量探测时长/分辨率并生成封面（顺序执行，避免压满磁盘）
      const { done, total } = await enrichPending();
      console.log(`[scan] 视频元数据富化完成：${done}/${total}`);
    } catch (e) {
      console.error('[scan] 扫描失败:', e.message);
    }
  });
});

function getLanIp() {
  const os = require('os');
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return config.host;
}
