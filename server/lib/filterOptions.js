const db = require('../db');

// 系统内置的 9 个真实状态（与 materials 路由保持一致）
const SYSTEM_STATUSES = [
  '待审核', '审核通过-待上线', '已上线', '内审驳回-修改中', '广审驳回-修改中', '客审驳回-修改中',
  '爆量了', '违规封户素材', '放弃测试',
];

// 默认状态筛选项：主页「状态」下拉框的初始内容
const DEFAULT_OPTIONS = [
  { key: 'pending', label: '待审核', statuses: ['待审核'] },
  { key: 'ready', label: '待上线', statuses: ['审核通过-待上线'] },
  { key: 'online', label: '已上线', statuses: ['已上线'] },
  { key: 'rejected', label: '驳回', statuses: ['内审驳回-修改中', '广审驳回-修改中', '客审驳回-修改中'] },
  { key: 'hot', label: '爆量', statuses: ['爆量了'] },
  { key: 'blocked', label: '违规封户', statuses: ['违规封户素材'] },
  { key: 'dropped', label: '放弃测试', statuses: ['放弃测试'] },
];

const OPTIONS_KEY = 'status_filter_options';

// 类目 / 品牌 / 标签 的下拉选项（全局，管理员维护）
const LIST_KINDS = ['category', 'brand', 'tag'];
const LIST_KEYS = { category: 'filter_list_category', brand: 'filter_list_brand', tag: 'filter_list_tag' };

function bad(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function defaultOptions() {
  return clone(DEFAULT_OPTIONS);
}

// 清洗筛选项定义：名称必填、至少映射一个系统状态、key 唯一
function sanitizeOptions(input) {
  if (!Array.isArray(input)) throw bad('筛选项格式不正确');
  const out = [];
  const seen = new Set();
  for (const raw of input.slice(0, 40)) {
    if (!raw || typeof raw !== 'object') continue;
    const label = String(raw.label ?? '').trim().slice(0, 20);
    const statuses = [...new Set(
      (Array.isArray(raw.statuses) ? raw.statuses : [])
        .map((s) => String(s))
        .filter((s) => SYSTEM_STATUSES.includes(s))
    )];
    if (!label || !statuses.length) throw bad('每个筛选项都需要名称和至少一个对应状态');
    let key = String(raw.key ?? '').trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(key) || seen.has(key)) {
      key = `opt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    }
    seen.add(key);
    out.push({ key, label, statuses });
  }
  if (!out.length) throw bad('至少保留一个状态筛选项');
  return out;
}

function getOptions() {
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(OPTIONS_KEY);
    if (!row || !row.value) return defaultOptions();
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed) || !parsed.length) return defaultOptions();
    return sanitizeOptions(parsed);
  } catch {
    return defaultOptions();
  }
}

function saveOptions(input) {
  const sanitized = sanitizeOptions(input);
  // 全局定义保持原有顺序（排序属于账号个人偏好）；新增项按提交顺序追加到末尾
  const prevOrder = getOptions().map((o) => o.key).filter((k) => sanitized.some((o) => o.key === k));
  const newKeys = sanitized.filter((o) => !prevOrder.includes(o.key)).map((o) => o.key);
  const map = new Map(sanitized.map((o) => [o.key, o]));
  const options = [...prevOrder, ...newKeys].map((k) => map.get(k));
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(OPTIONS_KEY, JSON.stringify(options));
  return options;
}

function normalizePrefs(raw) {
  const order = Array.isArray(raw?.order) ? raw.order.map((s) => String(s)).slice(0, 100) : [];
  const hidden = Array.isArray(raw?.hidden) ? raw.hidden.map((s) => String(s)).slice(0, 100) : [];
  return { order: [...new Set(order)], hidden: [...new Set(hidden)] };
}

function getPrefs(userId) {
  try {
    const row = db.prepare('SELECT filter_prefs FROM users WHERE id = ?').get(userId);
    if (!row || !row.filter_prefs) return { order: [], hidden: [] };
    return normalizePrefs(JSON.parse(row.filter_prefs));
  } catch {
    return { order: [], hidden: [] };
  }
}

function savePrefs(userId, raw) {
  const prefs = normalizePrefs(raw);
  db.prepare('UPDATE users SET filter_prefs = ? WHERE id = ?').run(JSON.stringify(prefs), userId);
  return prefs;
}

function getState(user) {
  return {
    options: getOptions(),
    prefs: getPrefs(user.id),
    systemStatuses: SYSTEM_STATUSES,
    isAdmin: user.role === 'admin',
  };
}

// ---------- 类目 / 品牌 / 标签 下拉选项 ----------
function listKey(kind) {
  if (!LIST_KINDS.includes(kind)) throw bad('不支持的下拉类型');
  return LIST_KEYS[kind];
}

function normalizeList(input) {
  if (!Array.isArray(input)) throw bad('下拉选项格式不正确');
  const out = [];
  for (const raw of input.slice(0, 200)) {
    const v = String(raw ?? '').trim().slice(0, 30);
    if (!v || out.includes(v)) continue;
    out.push(v);
  }
  return out;
}

function getList(kind) {
  const key = listKey(kind);
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row || !row.value) return [];
    return normalizeList(JSON.parse(row.value));
  } catch {
    return [];
  }
}

function saveList(kind, input) {
  const key = listKey(kind);
  const list = normalizeList(input);
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, JSON.stringify(list));
  return list;
}

function getListsState(user) {
  return {
    lists: { category: getList('category'), brand: getList('brand'), tag: getList('tag') },
    isAdmin: user.role === 'admin',
  };
}

module.exports = {
  SYSTEM_STATUSES,
  DEFAULT_OPTIONS,
  LIST_KINDS,
  getOptions,
  saveOptions,
  getPrefs,
  savePrefs,
  getState,
  sanitizeOptions,
  getList,
  saveList,
  getListsState,
};