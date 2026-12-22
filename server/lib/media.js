const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const util = require('util');
const config = require('../config');
const { extOf } = require('./types');

const execFileAsync = util.promisify(execFile);

function cmdAvailable(cmd) {
  // 绝对路径校验文件是否存在；命令名则交给系统 PATH 解析
  if (path.isAbsolute(cmd)) return fs.existsSync(cmd);
  return true;
}

async function probe(absPath) {
  const out = { duration: 0, width: 0, height: 0 };
  if (!cmdAvailable(config.ffprobe)) return out;
  try {
    const { stdout } = await execFileAsync(
      config.ffprobe,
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
  if (type !== 'video' && type !== 'image') return '';
  if (!cmdAvailable(config.ffmpeg)) return '';
  try {
    const args = ['-y'];
    if (type === 'video') args.push('-ss', '0.5');
    args.push('-i', absPath, '-frames:v', '1', '-vf', 'scale=320:-1', '-q:v', '4', posterFile);
    await execFileAsync(config.ffmpeg, args, { timeout: 20000 });
    return path.relative(config.rootDir, posterFile).replace(/\\/g, '/');
  } catch (e) {
    return '';
  }
}

module.exports = { probe, ensurePoster, extOf };
