const config = require('./config');
const app = require('./app');
const { runScan, enrichPending } = require('./lib/scan');
const { processPreviewQueue } = require('./lib/preview');
const { toolStatus } = require('./lib/media');
const { startAutomaticBackup } = require('./lib/backup');

app.listen(config.port, config.host, () => {
  console.log('[lan-video-library] 服务已启动');
  console.log(`本机访问:   http://127.0.0.1:${config.port}`);
  console.log(`局域网访问: http://${getLanIp()}:${config.port}`);
  console.log(`API 前缀:   ${config.apiPrefix}`);
  console.log(`成片库目录: ${config.finalRoots.join(' ; ') || '（未配置）'}`);
  console.log(`素材库目录: ${config.rawRoots.join(' ; ') || '（未配置）'}`);
  const tools = toolStatus();
  if (tools.ffmpeg && tools.ffprobe) {
    console.log(`[tools] FFmpeg 工具链就绪: ffmpeg=${tools.ffmpegPath} ffprobe=${tools.ffprobePath}`);
  } else {
    console.warn(`[tools] 未检测到完整 FFmpeg 工具链（ffmpeg=${tools.ffmpeg}, ffprobe=${tools.ffprobe}）`);
  }
  startAutomaticBackup();
  // 首次扫描、元数据/缩略图与兼容预览都在后台执行，不阻塞服务启动。
  setImmediate(async () => {
    try {
      const n = await runScan();
      console.log(`[scan] 首次目录扫描完成，入库/命中 ${n} 个素材文件`);
      const { done, total } = await enrichPending();
      console.log(`[scan] 元数据与封面处理完成：${done}/${total}`);
      const preview = await processPreviewQueue();
      console.log(`[preview] 兼容预览处理完成：${preview.done}/${preview.total}`);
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
