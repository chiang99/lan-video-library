const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const config = require('./config');

const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user',   -- admin | user
  display_name  TEXT DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'active', -- active | disabled
  created_at    TEXT DEFAULT (datetime('now','localtime')),
  last_login    TEXT
);

CREATE TABLE IF NOT EXISTS materials (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  rel_path     TEXT NOT NULL,                 -- 相对所属素材根目录的路径
  root_index   INTEGER DEFAULT 0,             -- 对应 config.mediaRoots 的下标
  abs_path     TEXT NOT NULL,
  name         TEXT NOT NULL,
  ext          TEXT DEFAULT '',
  type         TEXT DEFAULT 'video',          -- video | image | audio | doc
  category     TEXT DEFAULT '',
  brand        TEXT DEFAULT '',
  status       TEXT DEFAULT '待审核',
  author       TEXT DEFAULT '',
  note         TEXT DEFAULT '',
  source       TEXT DEFAULT 'scan',           -- scan | upload
  duration     REAL DEFAULT 0,
  width        INTEGER DEFAULT 0,
  height       INTEGER DEFAULT 0,
  size         INTEGER DEFAULT 0,
  poster_path  TEXT DEFAULT '',
  created_at   TEXT DEFAULT (datetime('now','localtime')),
  updated_at   TEXT DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS tags (
  id    INTEGER PRIMARY KEY AUTOINCREMENT,
  name  TEXT NOT NULL UNIQUE,
  kind  TEXT NOT NULL DEFAULT 'public'       -- public | private
);

CREATE TABLE IF NOT EXISTS material_tags (
  material_id INTEGER NOT NULL,
  tag_id      INTEGER NOT NULL,
  PRIMARY KEY (material_id, tag_id),
  FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comments (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL,
  user_id     INTEGER,
  author      TEXT DEFAULT '',
  content     TEXT DEFAULT '',
  time_offset REAL DEFAULT 0,
  created_at  TEXT DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS material_versions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL,
  version     INTEGER DEFAULT 1,
  rel_path    TEXT NOT NULL,
  note        TEXT DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now','localtime')),
  FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER,
  username      TEXT DEFAULT '',
  action        TEXT NOT NULL,
  material_id   INTEGER,
  material_name TEXT DEFAULT '',
  detail        TEXT DEFAULT '',
  ip            TEXT DEFAULT '',
  created_at    TEXT DEFAULT (datetime('now','localtime'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_materials_rel_root ON materials(rel_path, root_index);
CREATE INDEX IF NOT EXISTS idx_materials_type ON materials(type);
CREATE INDEX IF NOT EXISTS idx_materials_status ON materials(status);
CREATE INDEX IF NOT EXISTS idx_materials_category ON materials(category);
CREATE INDEX IF NOT EXISTS idx_materials_brand ON materials(brand);
`);

// 兼容已有库：补齐 library 字段（final=成片库，raw=素材库）
const materialCols = db.prepare('PRAGMA table_info(materials)').all().map((c) => c.name);
if (!materialCols.includes('library')) {
  db.exec("ALTER TABLE materials ADD COLUMN library TEXT NOT NULL DEFAULT 'raw'");
  // 既有视频默认归入成片库，图片/音频/文档归入素材库
  db.exec("UPDATE materials SET library='final' WHERE type='video'");
}
db.exec('CREATE INDEX IF NOT EXISTS idx_materials_library ON materials(library)');

// 兼容已有库：收藏标记与软删除（回收站）
if (!materialCols.includes('favorite')) {
  db.exec('ALTER TABLE materials ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0');
}
if (!materialCols.includes('deleted_at')) {
  db.exec('ALTER TABLE materials ADD COLUMN deleted_at TEXT');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_materials_favorite ON materials(favorite)');
db.exec('CREATE INDEX IF NOT EXISTS idx_materials_deleted_at ON materials(deleted_at)');

// 兼容已有库：账号级筛选偏好与令牌版本。修改密码、禁用账号后通过版本号撤销旧令牌。
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('filter_prefs')) {
  db.exec("ALTER TABLE users ADD COLUMN filter_prefs TEXT DEFAULT ''");
}
if (!userCols.includes('token_version')) {
  db.exec('ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0');
}

// 兼容已有库：浏览器兼容预览。状态为 pending/processing/ready/failed/not_required。
const currentMaterialCols = db.prepare('PRAGMA table_info(materials)').all().map((c) => c.name);
for (const [name, definition] of Object.entries({
  video_codec: "TEXT DEFAULT ''",
  audio_codec: "TEXT DEFAULT ''",
  preview_path: "TEXT DEFAULT ''",
  preview_status: "TEXT DEFAULT ''",
  preview_error: "TEXT DEFAULT ''",
})) {
  if (!currentMaterialCols.includes(name)) db.exec(`ALTER TABLE materials ADD COLUMN ${name} ${definition}`);
}
db.exec("UPDATE materials SET preview_status='pending' WHERE preview_status='processing'");
db.exec('CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_logs(created_at, id)');
db.exec('CREATE INDEX IF NOT EXISTS idx_activity_material ON activity_logs(material_id, id)');

// 首次启动写入初始管理员
const existingAdmin = db.prepare('SELECT id FROM users WHERE username = ?').get(config.admin.username);
if (!existingAdmin) {
  const hash = bcrypt.hashSync(config.admin.password, 10);
  db
    .prepare('INSERT INTO users (username, password_hash, role, display_name, status) VALUES (?,?,?,?,?)')
    .run(config.admin.username, hash, 'admin', '管理员', 'active');
}

module.exports = db;
