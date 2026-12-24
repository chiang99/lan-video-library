<template>
  <el-dropdown
    trigger="contextmenu"
    :disabled="selectMode"
    placement="bottom-start"
    @command="onStatusCmd"
  >
    <div
      class="card"
      :class="{ selected: selectMode && selected, selecting: selectMode }"
      @click="onCardClick"
      @pointerdown="onPressStart"
      @pointerup="onPressEnd"
      @pointermove="onPressMove"
      @pointercancel="onPressEnd"
      @pointerleave="onPressEnd"
      @contextmenu.prevent
    >
      <div class="cover" @mouseenter="onEnter" @mouseleave="onLeave">
        <!-- 模糊背景铺满，前景 contain 完整显示不裁切 -->
        <img v-if="bgSrc" class="blur-bg" :src="bgSrc" aria-hidden="true" alt="" />

        <!-- 图片：优先缩略图，缺失回退原图 -->
        <img v-if="item.type === 'image'" :src="bgSrc || placeholder" :alt="item.name" class="thumb fg" loading="lazy" />
        <!-- 视频：悬停 120ms 后再加载预览，避免快速划过时浪费带宽 -->
        <template v-else-if="item.type === 'video'">
          <video
            v-if="hovering"
            ref="videoEl"
            :src="withToken(item.streamUrl)"
            class="thumb fg"
            autoplay
            loop
            playsinline
            :muted="muted"
          />
          <img v-else :src="bgSrc || placeholder" class="thumb fg" :alt="item.name" loading="lazy" />
        </template>
        <!-- 音频 / 文档占位 -->
        <div v-else class="thumb fg placeholder">
          <el-icon :size="40"><Headset v-if="item.type === 'audio'" /><Document v-else /></el-icon>
          <span>{{ item.ext }}</span>
        </div>

        <span v-if="!selectMode" class="badge type-badge">{{ typeLabel }}</span>
        <span class="badge status-badge" :class="'tone-' + statusTone(item.status)">{{ item.status }}</span>
        <span v-if="item.duration && !selectMode" class="duration">{{ fmtDuration(item.duration) }}</span>
        <span v-if="hovering && item.type === 'video' && muted" class="muted-badge">静音·点击页面后有声</span>

        <!-- 多选模式：复选框引导点击 -->
        <span v-if="selectMode" class="check" :class="{ on: selected }">
          <el-icon v-if="selected"><Check /></el-icon>
        </span>
      </div>
      <div class="meta">
        <div class="title-row">
          <div class="title" :title="item.name">{{ item.name }}</div>
          <button
            type="button"
            class="star"
            :class="{ on: item.favorite }"
            :title="item.favorite ? '取消收藏' : '收藏'"
            :aria-label="item.favorite ? '取消收藏' : '收藏'"
            @click.stop="$emit('favorite', item)"
          >
            <el-icon><StarFilled v-if="item.favorite" /><Star v-else /></el-icon>
          </button>
        </div>
        <div class="sub">
          <span>{{ item.author || '—' }}</span>
          <span>{{ item.sizeText }}</span>
        </div>
        <div v-if="item.tags?.length" class="tags">
          <el-tag v-for="t in item.tags.slice(0, 3)" :key="t" size="small" effect="plain">{{ t }}</el-tag>
          <span v-if="item.tags.length > 3" class="tag-more">+{{ item.tags.length - 3 }}</span>
        </div>
      </div>
    </div>

    <template #dropdown>
      <el-dropdown-menu class="status-menu">
        <el-dropdown-item disabled class="menu-head">快捷改状态</el-dropdown-item>
        <el-dropdown-item
          v-for="s in STATUS_LIST"
          :key="s"
          :command="s"
          :class="['tone-' + statusTone(s), { 'is-current': s === item.status }]"
        >
          <span class="dot"></span>{{ s }}
          <el-icon v-if="s === item.status" class="cur-icon"><Check /></el-icon>
        </el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
import { computed, ref, nextTick, onMounted, onBeforeUnmount } from 'vue';
import { Headset, Document, Star, StarFilled, Check } from '@element-plus/icons-vue';
import { isTouchDevice } from '../composables/useMobile';
import { statusTone, STATUS_LIST } from '../utils/status';
import { fmtDuration } from '../utils/format';

const props = defineProps({
  item: { type: Object, required: true },
  selectMode: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
});
const emit = defineEmits(['open', 'toggle', 'favorite', 'status', 'longpress']);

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
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="%23d1d1d6"/><text x="50%" y="50%" fill="%236e6e73" text-anchor="middle" font-size="16">无封面</text></svg>';

// 模糊背景底图：视频优先封面，图片用原图
const bgSrc = computed(() => {
  const it = props.item;
  if (it.type === 'image') return withToken(it.streamUrl);
  if (it.type === 'video') return it.posterUrl ? withToken(it.posterUrl) : '';
  return '';
});

const typeLabel = computed(() => ({ video: '视频', image: '图片', audio: '音频', doc: '文档' }[props.item.type] || props.item.type));

// 手机等触屏设备没有真正的悬停：不做悬停预览，轻点卡片直接进详情播放
const touchOnly = isTouchDevice();

let hoverTimer = null;
function onEnter() {
  if (touchOnly || props.selectMode) return;
  clearTimeout(hoverTimer);
  hoverTimer = setTimeout(() => startPreview(), 120);
}
async function startPreview() {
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
  clearTimeout(hoverTimer);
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
  clearTimeout(hoverTimer);
  clearPress();
  document.removeEventListener('pointerdown', onUserActivate, true);
  document.removeEventListener('keydown', onUserActivate, true);
});

// 点击：多选模式切换选中；否则打开详情（长按后不触发）
let pressTimer = null;
let pressStart = { x: 0, y: 0 };
let longPressed = false;
function clearPress() {
  clearTimeout(pressTimer);
  pressTimer = null;
}
function onPressStart(e) {
  if (!touchOnly && e.pointerType !== 'touch') return;
  if (props.selectMode) return;
  longPressed = false;
  pressStart = { x: e.clientX, y: e.clientY };
  clearPress();
  pressTimer = setTimeout(() => {
    longPressed = true;
    emit('longpress', props.item);
  }, 550);
}
function onPressMove(e) {
  if (!pressTimer) return;
  if (Math.abs(e.clientX - pressStart.x) > 8 || Math.abs(e.clientY - pressStart.y) > 8) clearPress();
}
function onPressEnd() {
  clearPress();
}
function onCardClick() {
  if (longPressed) { longPressed = false; return; }
  if (props.selectMode) emit('toggle', props.item);
  else emit('open', props.item);
}

function onStatusCmd(s) {
  if (s && s !== props.item.status) emit('status', { item: props.item, status: s });
}
</script>

<style scoped>
.card {
  width: 100%;
  background: var(--app-card);
  border: 1px solid var(--app-card-border);
  border-radius: 18px; overflow: hidden; cursor: pointer;
  box-shadow: var(--app-shadow);
  transition: transform 0.22s ease, box-shadow 0.22s ease, background 0.22s ease;
  -webkit-user-select: none; user-select: none;
  -webkit-touch-callout: none;
}
.card:hover { transform: translateY(-4px); box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08), 0 18px 40px rgba(0, 0, 0, 0.12); }
.card.selected { box-shadow: 0 0 0 2.5px #0071e3, 0 10px 26px rgba(0, 113, 227, 0.22); }
.card.selected:hover { transform: none; }
.card.selecting { cursor: default; }

.cover { position: relative; aspect-ratio: 9 / 16; background: #e5e5ea; overflow: hidden; }
html.dark .cover { background: #2c2c2e; }
.blur-bg {
  position: absolute; inset: -12%;
  width: 124%; height: 124%; object-fit: cover;
  filter: blur(22px) saturate(1.25) brightness(0.92);
  transform: scale(1.05);
  pointer-events: none;
}
.thumb { display: block; }
.fg { position: relative; z-index: 1; width: 100%; height: 100%; object-fit: contain; }
.placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: var(--app-text-3); }

.badge {
  position: absolute; z-index: 2; font-size: 11px; padding: 3px 8px; border-radius: 8px; color: #fff;
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
  max-width: calc(100% - 20px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  line-height: 1.35;
}
.type-badge { left: 10px; top: 10px; background: rgba(0, 0, 0, 0.42); }
.status-badge { right: 10px; top: 10px; background: var(--tone, #636366); }
.status-badge.tone-hot { background: linear-gradient(135deg, #ffd60a, #ff9f0a); color: #3a2a00; }
.status-badge.tone-online { color: #fff; }
.duration { position: absolute; z-index: 2; right: 10px; bottom: 10px; color: #fff; font-size: 12px; background: rgba(0, 0, 0, 0.45); padding: 2px 8px; border-radius: 8px; }
.muted-badge { position: absolute; z-index: 2; left: 10px; bottom: 10px; color: #fff; font-size: 11px; background: rgba(0, 0, 0, 0.55); padding: 2px 8px; border-radius: 8px; }

.check {
  position: absolute; z-index: 3; left: 10px; top: 10px;
  width: 24px; height: 24px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.32); border: 1.5px solid rgba(255, 255, 255, 0.9);
  color: #fff; display: flex; align-items: center; justify-content: center;
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  transition: background 0.15s, transform 0.15s;
}
.check.on { background: #0071e3; border-color: #0071e3; transform: scale(1.05); }
.check .el-icon { font-size: 15px; }

.meta { padding: 13px 14px 15px; }
.title-row { display: flex; align-items: center; gap: 6px; }
.title { flex: 1; min-width: 0; font-size: 14px; font-weight: 500; line-height: 1.4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--app-text); }
.star {
  flex: 0 0 auto; width: 24px; height: 24px; padding: 0; margin: -2px -4px -2px 0;
  border: 0; border-radius: 999px; background: transparent; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
  color: var(--app-text-3); opacity: 0; transition: opacity 0.18s, color 0.18s, transform 0.15s;
}
.star .el-icon { font-size: 17px; }
.card:hover .star, .star:focus-visible { opacity: 1; }
.star:hover { color: #ff9f0a; transform: scale(1.12); }
.star.on { opacity: 1; color: #ff9f0a; }
.sub { display: flex; justify-content: space-between; font-size: 12px; color: var(--app-text-3); margin-top: 6px; gap: 8px; }
.tags { margin-top: 8px; display: flex; gap: 5px; flex-wrap: wrap; align-items: center; }
.tag-more { font-size: 12px; color: var(--app-text-3); }
.tags :deep(.el-tag) { border-radius: 6px; }

.dot { display: inline-block; width: 8px; height: 8px; border-radius: 999px; background: var(--tone, #8e8e93); margin-right: 8px; flex: 0 0 auto; }
.status-menu .menu-head { font-size: 12px; color: var(--app-text-3); padding-bottom: 4px; cursor: default; }
.status-menu .cur-icon { margin-left: 8px; font-size: 14px; color: var(--tone, #0071e3); }
.status-menu :deep(.el-dropdown-menu__item.is-current) { font-weight: 600; background: var(--app-fill); }

/* 触屏设备没有真正悬停：取消 hover 浮起，改用按下轻微缩放作为点击反馈 */
@media (hover: none) {
  .card:hover { transform: none; box-shadow: var(--app-shadow); }
  .card:active { transform: scale(0.98); }
  .star { opacity: 1; }
}
</style>