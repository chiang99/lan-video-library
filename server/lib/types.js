const path = require('path');
const config = require('../config');

function extOf(fileName) {
  return path.extname(fileName).toLowerCase();
}

function typeOf(fileName) {
  const ext = extOf(fileName);
  if (config.videoExt.includes(ext)) return 'video';
  if (config.imageExt.includes(ext)) return 'image';
  if (config.audioExt.includes(ext)) return 'audio';
  if (config.docExt.includes(ext)) return 'doc';
  return 'other';
}

function isSupported(fileName) {
  return typeOf(fileName) !== 'other';
}

function fmtSize(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

module.exports = { extOf, typeOf, isSupported, fmtSize };
