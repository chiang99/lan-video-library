const path = require('path');

// 同时兼容 Windows 大小写与路径分隔符，避免用根目录字符串前缀误判（如 foo 与 foobar）。
function isPathInside(root, candidate, { allowEqual = false } = {}) {
  if (!root || !candidate) return false;
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  if (relative === '') return allowEqual;
  return !relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative);
}

module.exports = { isPathInside };
