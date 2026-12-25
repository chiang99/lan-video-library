function isNativeCompatible(m) {
  const ext = String(m.ext || '').toLowerCase();
  const video = String(m.videoCodec ?? m.video_codec ?? '').toLowerCase();
  const audio = String(m.audioCodec ?? m.audio_codec ?? '').toLowerCase();
  return ['.mp4', '.m4v', '.mov'].includes(ext)
    && video === 'h264'
    && ['', 'aac', 'mp3'].includes(audio);
}

module.exports = { isNativeCompatible };
