const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const localEnv = fs.existsSync(path.join(__dirname, '..', '.env'))
  ? require('dotenv').parse(fs.readFileSync(path.join(__dirname, '..', '.env')))
  : {};
const ffmpeg = process.env.FFMPEG_PATH || localEnv.FFMPEG_PATH || path.join(__dirname, '..', 'runtime', 'ffmpeg', 'bin', 'ffmpeg.exe');
const ffprobe = process.env.FFPROBE_PATH || localEnv.FFPROBE_PATH || path.join(__dirname, '..', 'runtime', 'ffmpeg', 'bin', 'ffprobe.exe');
const available = fs.existsSync(ffmpeg) && fs.existsSync(ffprobe);

test('真实 MKV 转码为可分段播放的 H.264/AAC 预览', { skip: !available }, async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lv-preview-'));
  process.env.DATA_DIR = path.join(temp, 'data');
  process.env.FINAL_ROOT = path.join(temp, 'final');
  process.env.RAW_ROOT = path.join(temp, 'raw');
  process.env.JWT_SECRET = 'preview-integration-secret-with-enough-length';
  process.env.ADMIN_USERNAME = 'admin';
  process.env.ADMIN_PASSWORD = 'preview-pass';
  process.env.FFMPEG_PATH = ffmpeg;
  process.env.FFPROBE_PATH = ffprobe;
  fs.mkdirSync(process.env.FINAL_ROOT, { recursive: true });
  fs.mkdirSync(process.env.RAW_ROOT, { recursive: true });
  const source = path.join(process.env.FINAL_ROOT, 'incompatible.mkv');
  execFileSync(ffmpeg, [
    '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=24',
    '-f', 'lavfi', '-i', 'sine=frequency=1000:sample_rate=44100',
    '-t', '1', '-c:v', 'mpeg4', '-q:v', '5', '-c:a', 'libmp3lame', source,
  ], { stdio: 'ignore' });

  const app = require('../server/app');
  const db = require('../server/db');
  const { ensurePreview } = require('../server/lib/preview');
  const info = db.prepare(`INSERT INTO materials
    (rel_path, root_index, abs_path, name, ext, type, library, video_codec, audio_codec, preview_status)
    VALUES ('incompatible.mkv', 0, ?, 'incompatible.mkv', '.mkv', 'video', 'final', 'mpeg4', 'mp3', 'pending')`).run(source);
  const id = Number(info.lastInsertRowid);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const result = await ensurePreview(id);
  assert.equal(result.status, 'ready');
  const probe = JSON.parse(execFileSync(ffprobe, [
    '-v', 'quiet', '-print_format', 'json', '-show_streams', result.path,
  ], { encoding: 'utf8' }));
  assert.ok(probe.streams.some((s) => s.codec_type === 'video' && s.codec_name === 'h264'));
  assert.ok(probe.streams.some((s) => s.codec_type === 'audio' && s.codec_name === 'aac'));

  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'preview-pass' }),
  });
  const { token } = await login.json();
  const detail = await (await fetch(`${base}/api/materials/${id}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  assert.equal(detail.previewStatus, 'ready');
  assert.ok(detail.previewUrl);
  const stream = await fetch(`${base}${detail.previewUrl}?token=${encodeURIComponent(token)}`, { headers: { Range: 'bytes=0-99' } });
  const body = Buffer.from(await stream.arrayBuffer());
  assert.equal(stream.status, 206, body.toString('utf8'));
  assert.equal(stream.headers.get('content-type'), 'video/mp4');
  assert.equal(body.byteLength, 100);
});
