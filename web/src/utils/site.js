import { reactive } from 'vue';

const DEFAULT_NAME = '片库';
const cached = localStorage.getItem('siteName');

export const siteState = reactive({
  name: cached?.trim() || DEFAULT_NAME,
});

export function setSiteName(value) {
  const name = String(value || '').trim() || DEFAULT_NAME;
  siteState.name = name;
  localStorage.setItem('siteName', name);
  return name;
}

export function applySiteTitle(route) {
  const title = route?.meta?.title;
  document.title = title && route.name !== 'login'
    ? `${title} · ${siteState.name}`
    : `${siteState.name} · 局域网视频素材管理`;
}
