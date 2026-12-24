import { ref, onMounted, onBeforeUnmount } from 'vue';

// 断点与 Layout / 各页面样式保持一致：宽度 ≤ 768px 视为手机显示
const MOBILE_QUERY = '(max-width: 768px)';

// 响应式的“当前是否为手机显示”，随窗口尺寸 / 横竖屏变化实时更新
export function useIsMobile() {
  const isMobile = ref(
    typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches
  );
  let mql = null;
  const update = () => { isMobile.value = mql ? mql.matches : false; };
  onMounted(() => {
    mql = window.matchMedia(MOBILE_QUERY);
    update();
    mql.addEventListener('change', update);
  });
  onBeforeUnmount(() => {
    if (mql) mql.removeEventListener('change', update);
  });
  return isMobile;
}

// 是否触屏设备（没有真正的鼠标悬停）
export function isTouchDevice() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(hover: none), (pointer: coarse)').matches;
}