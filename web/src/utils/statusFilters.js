import { reactive } from 'vue';
import client from '../api/client';
import { STATUS_LIST } from './status';

// 默认状态筛选项（与后端 server/lib/filterOptions.js 保持一致）
export const DEFAULT_STATUS_OPTIONS = [
  { key: 'pending', label: '待审核', statuses: ['待审核'] },
  { key: 'ready', label: '待上线', statuses: ['审核通过-待上线'] },
  { key: 'online', label: '已上线', statuses: ['已上线'] },
  { key: 'rejected', label: '驳回', statuses: ['内审驳回-修改中', '广审驳回-修改中', '客审驳回-修改中'] },
  { key: 'hot', label: '爆量', statuses: ['爆量了'] },
  { key: 'blocked', label: '违规封户', statuses: ['违规封户素材'] },
  { key: 'dropped', label: '放弃测试', statuses: ['放弃测试'] },
];

function cloneOptions(list) {
  return list.map((o) => ({ key: o.key, label: o.label, statuses: [...(o.statuses || [])] }));
}

// 全局共享：状态筛选项定义（管理员维护）+ 当前账号偏好（各账号各自保存）
export const statusFilterState = reactive({
  options: cloneOptions(DEFAULT_STATUS_OPTIONS),
  prefs: { order: [], hidden: [] },
  systemStatuses: [...STATUS_LIST],
  isAdmin: false,
  loaded: false,
});

function applyState(res) {
  if (Array.isArray(res?.options) && res.options.length) {
    statusFilterState.options = cloneOptions(res.options);
  }
  statusFilterState.prefs = {
    order: Array.isArray(res?.prefs?.order) ? [...res.prefs.order] : [],
    hidden: Array.isArray(res?.prefs?.hidden) ? [...res.prefs.hidden] : [],
  };
  if (Array.isArray(res?.systemStatuses) && res.systemStatuses.length) {
    statusFilterState.systemStatuses = [...res.systemStatuses];
  }
  statusFilterState.isAdmin = !!res?.isAdmin;
  statusFilterState.loaded = true;
}

export async function loadStatusFilters(force = false) {
  if (statusFilterState.loaded && !force) return statusFilterState;
  try {
    const res = await client.get('/settings/status-filters', { silent: true });
    applyState(res);
  } catch {
    statusFilterState.loaded = true;
  }
  return statusFilterState;
}

// 仅管理员：保存全局的状态筛选项定义（名称 / 对应状态 / 增删）
export async function saveStatusFilterOptions(options) {
  const res = await client.put('/settings/status-filters/options', { options });
  if (Array.isArray(res?.options)) statusFilterState.options = cloneOptions(res.options);
  return res;
}

// 任意账号：保存自己的显示与排序偏好
export async function saveStatusFilterPrefs(prefs) {
  const res = await client.put('/settings/status-filters/prefs', prefs);
  statusFilterState.prefs = {
    order: Array.isArray(res?.prefs?.order) ? [...res.prefs.order] : [],
    hidden: Array.isArray(res?.prefs?.hidden) ? [...res.prefs.hidden] : [],
  };
  if (Array.isArray(res?.options)) statusFilterState.options = cloneOptions(res.options);
  return res;
}

// 按当前账号的排序 / 隐藏偏好整理出最终显示的筛选项
export function orderedVisibleOptions(options = statusFilterState.options, prefs = statusFilterState.prefs) {
  const map = new Map(options.map((o) => [o.key, o]));
  const order = (prefs?.order || []).filter((k) => map.has(k));
  const orderSet = new Set(order);
  const rest = options.filter((o) => !orderSet.has(o.key)).map((o) => o.key);
  const hidden = new Set(prefs?.hidden || []);
  return [...order, ...rest].map((k) => map.get(k)).filter((o) => o && !hidden.has(o.key));
}