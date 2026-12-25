import { reactive } from 'vue';
import client from '../api/client';

export const LIST_KINDS = ['category', 'brand', 'tag'];
export const LIST_LABELS = { category: '类目', brand: '品牌', tag: '标签' };

// 全局共享：类目 / 品牌 / 标签 的下拉选项（管理员在「筛选设置」里维护）
export const filterListState = reactive({
  lists: { category: [], brand: [], tag: [] },
  isAdmin: false,
  loaded: false,
});

function apply(res) {
  for (const k of LIST_KINDS) {
    filterListState.lists[k] = Array.isArray(res?.lists?.[k]) ? [...res.lists[k]] : [];
  }
  filterListState.isAdmin = !!res?.isAdmin;
  filterListState.loaded = true;
}

export async function loadFilterLists(force = false) {
  if (filterListState.loaded && !force) return filterListState;
  try {
    const res = await client.get('/settings/filter-lists', { silent: true });
    apply(res);
  } catch {
    filterListState.loaded = true;
  }
  return filterListState;
}

export async function saveFilterList(kind, options) {
  const res = await client.put(`/settings/filter-lists/${kind}`, { options });
  if (Array.isArray(res?.options)) filterListState.lists[kind] = [...res.options];
  return res;
}

// 下拉选项 = 设置里维护的选项（在前）+ 素材中已有但未配置的值（去重追加）
export function mergeListOptions(kind, autoValues = []) {
  const out = [...(filterListState.lists[kind] || [])];
  const seen = new Set(out);
  for (const v of autoValues || []) {
    const s = String(v ?? '').trim();
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}