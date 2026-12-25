const db = require('../db');

const KEYS = { final: 'final_root', raw: 'raw_root', upload: 'upload_dir', siteName: 'site_name' };

function getAll() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    finalRoot: map[KEYS.final] || '',
    rawRoot: map[KEYS.raw] || '',
    uploadDir: map[KEYS.upload] || '',
    siteName: map[KEYS.siteName] || '片库',
  };
}

function save({ finalRoot, rawRoot, uploadDir, siteName }) {
  const set = (k, v) =>
    db
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(k, v || '');
  set(KEYS.final, finalRoot || '');
  set(KEYS.raw, rawRoot || '');
  if (uploadDir !== undefined) set(KEYS.upload, uploadDir || 'data/uploads');
  if (siteName !== undefined) set(KEYS.siteName, siteName || '片库');
  return getAll();
}

module.exports = { getAll, save, KEYS };
