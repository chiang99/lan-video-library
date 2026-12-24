const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const config = require('../config');
const { extOf } = require('./types');

const execFileAsync = util.promisify(execFile);

// 命令解析缓存：绝对路径校验存在性；裸命令名在项目便携目录与系统 PATH 中查找可执行文件
const toolCache = new Map();

function localBinDir() {
  return path.join(config.rootDir, 'runtime', 'ffmpeg', 'bin');
}

function resolveTool(cmd) {
  if (!cmd) return null;
  if (toolCache.has(cmd)) return toolCache.get(cmd);

  let resolved = null;
  if (path.isAbsolute(cmd)) {
    resolved = fs.existsSync(cmd) ? cmd : null;
  } else {
    const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
    const searchDirs = [localBinDir(), ...(process.env.PATH || '').split(path.delimiter)];
    outer: for (const dir of searchDirs) {
      if (!dir) continue;
      for (const ext of exts) {
        const candidate = path.join(dir, cmd + ext);
        if (fs.existsSync(candidate)) {
          resolved = candidate;
          break outer;
        }
      }
    }
  }
  toolCache.set(cmd, resolved);
  return resolved;
}

function toolAvailable(cmd) {
  return !!resolveTool(cmd);
}

// 供前端/后台展示工具链就绪状态
function toolStatus() {
  return {
    ffmpeg: toolAvailable(config.ffmpeg),
    ffprobe: toolAvailable(config.ffprobe),
    ffmpegPath: resolveTool(config.ffmpeg) || '',
    ffprobePath: resolveTool(config.ffprobe) || '',
  };
}

async function probe(absPath) {
  const out = { duration: 0, width: 0, height: 0 };
  const ffprobe = resolveTool(config.ffprobe);
  if (!ffprobe) return out;
  try {
    const { stdout } = await execFileAsync(
      ffprobe,
      [
        '-v', 'quiet',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        absPath,
      ],
      { timeout: 15000 }
    );
    const info = JSON.parse(stdout);
    const v = (info.streams || []).find((s) => s.codec_type === 'video');
    if (v) {
      out.width = Number(v.width) || 0;
      out.height = Number(v.height) || 0;
    }
    out.duration = Number(info.format?.duration) || Number(v?.duration) || 0;
  } catch (e) {
    // 探测失败不阻断入库，元数据留空
  }
  return out;
}

async function ensurePoster(absPath, materialId, type) {
  const posterFile = path.join(config.posterDir, `${materialId}.jpg`);
  if (fs.existsSync(posterFile)) return path.relative(config.rootDir, posterFile).replace(/\\/g, '/');
  // 图片封面直接用原图流地址（前端回退 streamUrl），不依赖 ffmpeg 生成缩略图
  if (type !== 'video') return '';
  const ffmpeg = resolveTool(config.ffmpeg);
  if (!ffmpeg) return '';
  try {
    const args = ['-y', '-ss', '0.5', '-i', absPath, '-frames:v', '1', '-vf', 'scale=320:-1', '-q:v', '4', posterFile];
    await execFileAsync(ffmpeg, args, { timeout: 20000 });
    return path.relative(config.rootDir, posterFile).replace(/\\/g, '/');
  } catch (e) {
    return '';
  }
}

module.exports = { probe, ensurePoster, extOf, resolveTool, toolAvailable, toolStatus };
