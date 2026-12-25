const db = require('../db');

const KEYS = {
  final: 'final_root',
  raw: 'raw_root',
  upload: 'upload_dir',
  siteName: 'site_name',
  trashRetentionDays: 'trash_retention_days',
};

function normalizeRetention(value) {
  const days = Number(value);
  return [0, 7, 30, 90].includes(days) ? days : 7;
}

function getAll() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    finalRoot: map[KEYS.final] || '',
    rawRoot: map[KEYS.raw] || '',
    uploadDir: map[KEYS.upload] || '',
    siteName: map[KEYS.siteName] || '片库',
    trashRetentionDays: normalizeRetention(map[KEYS.trashRetentionDays] ?? 7),
  };
}

function save({ finalRoot, rawRoot, uploadDir, siteName, trashRetentionDays }) {
  const set = (k, v) =>
    db
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(k, String(v ?? ''));
  if (finalRoot !== undefined) set(KEYS.final, finalRoot || '');
  if (rawRoot !== undefined) set(KEYS.raw, rawRoot || '');
  if (uploadDir !== undefined) set(KEYS.upload, uploadDir || 'data/uploads');
  if (siteName !== undefined) set(KEYS.siteName, siteName || '片库');
  if (trashRetentionDays !== undefined) set(KEYS.trashRetentionDays, normalizeRetention(trashRetentionDays));
  return getAll();
}

module.exports = { getAll, save, normalizeRetention, KEYS };
