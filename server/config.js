require('dotenv').config();
const path = require('path');
const fs = require('fs');

const ROOT_DIR = path.resolve(__dirname, '..');

function parseList(str) {
  return (str || '')
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function applyRoots({ finalRoot, rawRoot, uploadDir }) {
  if (finalRoot !== undefined) config.finalRoots = parseList(finalRoot);
  if (rawRoot !== undefined) config.rawRoots = parseList(rawRoot);
  if (uploadDir) {
    config.uploadDir = path.resolve(ROOT_DIR, uploadDir);
    fs.mkdirSync(config.uploadDir, { recursive: true });
  }
  config.mediaRoots = [...config.finalRoots, ...config.rawRoots];
}

// 成片库 / 素材库各自的扫描目录；多个目录用 ; 或 , 分隔
const FINAL_ROOTS = parseList(process.env.FINAL_ROOT || '');
const RAW_ROOTS = parseList(process.env.RAW_ROOT || process.env.MEDIA_ROOT || 'G:\\');
// 兼容旧配置 MEDIA_ROOT：未单独设置 RAW_ROOT 时作为素材库目录
const mediaRoots = [...FINAL_ROOTS, ...RAW_ROOTS];

const DATA_ROOT = path.resolve(ROOT_DIR, process.env.DATA_DIR || 'data');
const UPLOAD_DIR = path.resolve(ROOT_DIR, process.env.UPLOAD_DIR || path.join(DATA_ROOT, 'uploads'));
const POSTER_DIR = path.resolve(ROOT_DIR, process.env.POSTER_DIR || path.join(DATA_ROOT, 'posters'));
const PREVIEW_DIR = path.resolve(ROOT_DIR, process.env.PREVIEW_DIR || path.join(DATA_ROOT, 'previews'));
const BACKUP_DIR = path.resolve(ROOT_DIR, process.env.BACKUP_DIR || path.join(DATA_ROOT, 'backups'));
const DB_FILE = path.join(DATA_ROOT, 'library.sqlite');

for (const dir of [UPLOAD_DIR, POSTER_DIR, PREVIEW_DIR, BACKUP_DIR, path.dirname(DB_FILE)]) {
  fs.mkdirSync(dir, { recursive: true });
}

const config = {
  rootDir: ROOT_DIR,
  host: process.env.HOST || '0.0.0.0',
  port: Number(process.env.PORT || 8080),
  apiPrefix: process.env.API_PREFIX || '/api',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtExpires: process.env.JWT_EXPIRES || '12h',
  finalRoots: FINAL_ROOTS,
  rawRoots: RAW_ROOTS,
  mediaRoots,
  uploadDir: UPLOAD_DIR,
  posterDir: POSTER_DIR,
  previewDir: PREVIEW_DIR,
  backupDir: BACKUP_DIR,
  dbFile: DB_FILE,
  videoExt: parseList(process.env.VIDEO_EXT || '.mp4,.mov,.mkv,.avi,.flv,.wmv,.m4v,.webm'),
  imageExt: parseList(process.env.IMAGE_EXT || '.jpg,.jpeg,.png,.webp,.gif,.bmp'),
  audioExt: parseList(process.env.AUDIO_EXT || '.mp3,.wav,.m4a,.aac,.flac'),
  docExt: parseList(process.env.DOC_EXT || '.txt,.md,.srt,.ass,.vtt,.json'),
  ffmpeg: process.env.FFMPEG_PATH || 'ffmpeg',
  ffprobe: process.env.FFPROBE_PATH || 'ffprobe',
  admin: {
    username: process.env.ADMIN_USERNAME || 'admin',
    password: process.env.ADMIN_PASSWORD || 'admin123',
  },
};

config.parseList = parseList;
config.applyRoots = applyRoots;

module.exports = config;
