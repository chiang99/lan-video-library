<template>
  <div class="card" @click="$emit('open', item)">
    <div class="cover" @mouseenter="onEnter" @mouseleave="onLeave">
      <!-- 图片优先用缩略图，缺失时回退原图 -->
      <img v-if="item.type === 'image'" :src="withToken(item.posterUrl || item.streamUrl)" :alt="item.name" class="thumb" loading="lazy" />
      <!-- 视频：悬停前显示封面，悬停后加载视频自动播放 -->
      <template v-else-if="item.type === 'video'">
        <img v-if="!hovering" :src="withToken(item.posterUrl) || placeholder" class="thumb" :alt="item.name" loading="lazy" />
        <video
          v-if="hovering"
          ref="videoEl"
          :src="withToken(item.streamUrl)"
          class="thumb"
          autoplay
          loop
          playsinline
          :muted="muted"
        />
      </template>
      <!-- 音频 / 文档占位 -->
      <div v-else class="thumb placeholder">
        <el-icon :size="40"><Headset v-if="item.type === 'audio'" /><Document v-else /></el-icon>
        <span>{{ item.ext }}</span>
      </div>

      <span class="badge type-badge">{{ typeLabel }}</span>
      <span class="badge status-badge" :class="statusClass">{{ item.status }}</span>
      <span v-if="item.duration" class="duration">{{ fmtDuration(item.duration) }}</span>
      <span v-if="hovering && item.type === 'video' && muted" class="muted-badge">静音·点击页面后有声</span>
    </div>
    <div class="meta">
      <div class="title" :title="item.name">{{ item.name }}</div>
      <div class="sub">
        <span>{{ item.author || '—' }}</span>
        <span>{{ item.sizeText }}</span>
      </div>
      <div v-if="item.tags?.length" class="tags">
        <el-tag v-for="t in item.tags.slice(0, 3)" :key="t" size="small" effect="plain">{{ t }}</el-tag>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { Headset, Document } from '@element-plus/icons-vue';
import { isTouchDevice } from '../composables/useMobile';

const props = defineProps({ item: { type: Object, required: true } });
defineEmits(['open']);

// 原生 video/img 不会携带 Authorization 头，把 token 放到 query 上
function withToken(url) {
  if (!url) return '';
  const t = localStorage.getItem('token') || '';
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(t)}`;
}

const hovering = ref(false);
const muted = ref(true);
const videoEl = ref(null);
const placeholder =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="%23e5e6eb"/><text x="50%" y="50%" fill="%239aa0a6" text-anchor="middle" font-size="16">无封面</text></svg>';

const typeLabel = computed(() => ({ video: '视频', image: '图片', audio: '音频', doc: '文档' }[props.item.type] || props.item.type));
const statusClass = computed(() => {
  const s = props.item.status;
  if (s.includes('驳回') || s.includes('违规')) return 'bad';
  if (s === '已上线' || s.includes('爆量')) return 'ok';
  return 'warn';
});

// 手机等触屏设备没有真正的悬停：不做悬停预览，轻点卡片直接进详情播放
const touchOnly = isTouchDevice();

async function onEnter() {
  if (touchOnly) return;
  hovering.value = true;
  await nextTick();
  const v = videoEl.value;
  if (!v) return;
  // 优先有声播放；浏览器自动播放策略拦截时先静音兜底，避免起不来
  v.muted = false;
  v.volume = 1;
  try {
    await v.play();
    muted.value = false;
  } catch {
    v.muted = true;
    muted.value = true;
    v.play().catch(() => {});
  }
}

function onLeave() {
  hovering.value = false;
  videoEl.value = null;
}

// 页面获得一次点击 / 按键（用户激活）后，解除当前悬停视频的静音
function onUserActivate() {
  const v = videoEl.value;
  if (v && hovering.value) {
    v.muted = false;
    v.volume = 1;
    muted.value = false;
    v.play().catch(() => {});
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onUserActivate, true);
  document.addEventListener('keydown', onUserActivate, true);
});
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onUserActivate, true);
  document.removeEventListener('keydown', onUserActivate, true);
});

function fmtDuration(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
</script>

<style scoped>
.card {
  background: rgba(255, 255, 255, 0.82); border: 1px solid rgba(255, 255, 255, 0.6);
  border-radius: 18px; overflow: hidden; cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px rgba(0, 0, 0, 0.06);
  transition: transform 0.22s ease, box-shadow 0.22s ease;
}

.card:hover { transform: translateY(-4px); box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08), 0 18px 40px rgba(0, 0, 0, 0.12); }
.cover { position: relative; aspect-ratio: 9 / 16; background: #e5e5ea; overflow: hidden; }
.thumb { width: 100%; height: 100%; object-fit: cover; display: block; }
.placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: #9aa0a6; }
.badge {
  position: absolute; font-size: 11px; padding: 3px 8px; border-radius: 8px; color: #fff;
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
}
.type-badge { left: 10px; top: 10px; background: rgba(0, 0, 0, 0.4); }
.status-badge { right: 10px; top: 10px; }
.status-badge.ok { background: #34c759; }
.status-badge.warn { background: #ff9500; }
.status-badge.bad { background: #ff3b30; }
.duration { position: absolute; right: 10px; bottom: 10px; color: #fff; font-size: 12px; background: rgba(0, 0, 0, 0.45); padding: 2px 8px; border-radius: 8px; }
.muted-badge { position: absolute; left: 10px; bottom: 10px; color: #fff; font-size: 11px; background: rgba(0, 0, 0, 0.55); padding: 2px 8px; border-radius: 8px; }
.meta { padding: 13px 14px 15px; }
.title { font-size: 14px; font-weight: 500; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sub { display: flex; justify-content: space-between; font-size: 12px; color: #86868b; margin-top: 6px; }
.tags { margin-top: 8px; display: flex; gap: 5px; flex-wrap: wrap; }

/* 触屏设备没有真正悬停：取消 hover 浮起，改用按下轻微缩放作为点击反馈 */
@media (hover: none) {
  .card:hover { transform: none; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px rgba(0, 0, 0, 0.06); }
  .card:active { transform: scale(0.98); }
}
</style>
