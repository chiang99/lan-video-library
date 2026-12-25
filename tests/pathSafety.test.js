const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { isPathInside } = require('../server/lib/pathSafety');
const { isNativeCompatible } = require('../server/lib/previewUtils');

test('目录边界不会把相似前缀目录误判为内部路径', () => {
  const root = path.resolve('D:/media/foo');
  assert.equal(isPathInside(root, path.join(root, 'a.mp4')), true);
  assert.equal(isPathInside(root, path.resolve('D:/media/foobar/a.mp4')), false);
  assert.equal(isPathInside(root, path.join(root, '../outside.mp4')), false);
  assert.equal(isPathInside(root, root), false);
  assert.equal(isPathInside(root, root, { allowEqual: true }), true);
});

test('只有常见浏览器封装与编码才跳过兼容转码', () => {
  assert.equal(isNativeCompatible({ ext: '.mp4', video_codec: 'h264', audio_codec: 'aac' }), true);
  assert.equal(isNativeCompatible({ ext: '.mov', video_codec: 'h264', audio_codec: '' }), true);
  assert.equal(isNativeCompatible({ ext: '.mkv', video_codec: 'h264', audio_codec: 'aac' }), false);
  assert.equal(isNativeCompatible({ ext: '.mp4', video_codec: 'hevc', audio_codec: 'aac' }), false);
  assert.equal(isNativeCompatible({ ext: '.mp4', video_codec: 'h264', audio_codec: 'ac3' }), false);
});
