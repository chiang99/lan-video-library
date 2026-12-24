<template>
  <div class="library">
    <!-- 筛选栏 -->
    <div class="filter-bar">
      <div class="left">
        <el-radio-group v-model="filters.type" @change="reload" class="type-group">
          <el-radio-button value="">全部</el-radio-button>
          <el-radio-button value="video">视频</el-radio-button>
          <el-radio-button value="image">图片</el-radio-button>
          <el-radio-button value="audio">音频</el-radio-button>
          <el-radio-button value="doc">文档</el-radio-button>
        </el-radio-group>
        <el-select v-model="filters.category" placeholder="类目" clearable filterable allow-create default-first-option class="w-140" @change="reload">
          <el-option v-for="c in meta.categories" :key="c" :label="c" :value="c" />
        </el-select>
        <el-select v-model="filters.brand" placeholder="品牌" clearable filterable allow-create default-first-option class="w-140" @change="reload">
          <el-option v-for="b in meta.brands" :key="b" :label="b" :value="b" />
        </el-select>
        <el-select v-model="filters.status" placeholder="状态" clearable class="w-160" @change="reload">
          <el-option v-for="s in meta.statuses" :key="s" :label="s" :value="s" />
        </el-select>
        <el-select v-model="filters.tag" placeholder="标签" clearable filterable allow-create default-first-option class="w-140" @change="reload">
          <el-option v-for="t in meta.tags" :key="t" :label="t" :value="t" />
        </el-select>
        <el-select v-model="filters.sort" placeholder="排序" class="w-150" @change="reload">
          <el-option label="最新优先" value="newest" />
          <el-option label="名称 A→Z" value="name" />
          <el-option label="名称 Z→A" value="name_desc" />
          <el-option label="大小从大到小" value="size" />
        </el-select>
      </div>
      <div class="right">
        <el-input v-model="filters.search" placeholder="搜索名称 / 备注" clearable class="w-220" @keyup.enter="reload" @clear="reload">
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <el-button @click="rescan"><el-icon><Refresh /></el-icon> 重新扫描</el-button>
        <el-button type="primary" @click="pickUpload"><el-icon><Upload /></el-icon> 上传入库</el-button>
        <input ref="fileInput" type="file" hidden multiple @change="onUpload" />
      </div>
    </div>

    <!-- 网格 -->
    <div v-if="list.length" class="grid">
      <MaterialCard v-for="item in list" :key="item.id" :item="item" @open="openDetail" />
    </div>
    <el-empty v-else description="暂无素材，可点击右上角上传或重新扫描目录" class="empty" />

    <div class="pager">
      <el-pagination
        layout="total, prev, pager, next"
        :total="total"
        :page-size="pageSize"
        :current-page="page"
        @current-change="onPage"
      />
    </div>

    <!-- 详情弹窗 -->
    <el-dialog v-model="detailVisible" :title="detail?.name || '素材详情'" width="860px" destroy-on-close @opened="tryDetailPlay">
      <div v-if="detail" class="detail">
        <div class="player">
          <template v-if="detail.type === 'video'">
            <video
              ref="detailVideo"
              :src="withToken(detail.streamUrl)"
              :poster="detail.posterUrl ? withToken(detail.posterUrl) : undefined"
              controls
              playsinline
              preload="auto"
              class="player-video"
              @volumechange="onDetailVolume"
            />
            <span v-if="detailMuted" class="muted-tip">已静音自动播放 · 点击播放器喇叭开启声音</span>
          </template>
          <img v-else-if="detail.type === 'image'" :src="withToken(detail.streamUrl)" class="player-img" />
          <audio v-else-if="detail.type === 'audio'" :src="withToken(detail.streamUrl)" controls class="player-audio" />
          <div v-else class="placeholder-doc">文档：{{ detail.name }}</div>
        </div>
        <div class="info">
          <el-descriptions :column="1" size="small" border>
            <el-descriptions-item label="ID">{{ detail.id }}</el-descriptions-item>
            <el-descriptions-item label="类型">{{ typeLabel(detail.type) }}</el-descriptions-item>
            <el-descriptions-item label="大小">{{ detail.sizeText }}</el-descriptions-item>
            <el-descriptions-item label="来源">{{ detail.source === 'upload' ? '上传入库' : '目录扫描' }}</el-descriptions-item>
            <el-descriptions-item label="上传时间">{{ detail.createdAt }}</el-descriptions-item>
          </el-descriptions>

          <el-form label-width="70px" class="meta-form">
            <el-form-item label="名称">
              <el-input v-model="detail.name" placeholder="素材名称" />
            </el-form-item>
            <el-form-item label="所属库">
              <el-select v-model="detail.library" class="w-full">
                <el-option label="成片" value="final" />
                <el-option label="素材" value="raw" />
              </el-select>
            </el-form-item>
            <el-form-item label="状态">
              <el-select v-model="detail.status" class="w-full">
                <el-option v-for="s in meta.statuses" :key="s" :label="s" :value="s" />
              </el-select>
            </el-form-item>
            <el-form-item label="类目">
              <el-input v-model="detail.category" placeholder="类目" />
            </el-form-item>
            <el-form-item label="品牌">
              <el-input v-model="detail.brand" placeholder="品牌" />
            </el-form-item>
            <el-form-item label="作者">
              <el-input v-model="detail.author" placeholder="作者" />
            </el-form-item>
            <el-form-item label="标签">
              <el-select v-model="detail.tags" multiple filterable allow-create default-first-option class="w-full" placeholder="添加标签">
                <el-option v-for="t in meta.tags" :key="t" :label="t" :value="t" />
              </el-select>
            </el-form-item>
            <el-form-item label="备注">
              <el-input v-model="detail.note" type="textarea" :rows="2" />
            </el-form-item>
          </el-form>

          <div class="actions">
            <el-button type="primary" :loading="saving" @click="saveDetail">保存信息</el-button>
            <el-button @click="downloadDetail"><el-icon><Download /></el-icon> 下载</el-button>
            <el-dropdown @command="onMore">
              <el-button>更多<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="copy">复制路径</el-dropdown-item>
                  <el-dropdown-item command="folder">打开文件夹</el-dropdown-item>
                  <el-dropdown-item command="delete" divided>删除文件</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>

          <div class="comments">
            <div class="cm-title">批注（{{ detail.comments?.length || 0 }}）</div>
            <div v-for="c in detail.comments" :key="c.id" class="cm-item">
              <span class="cm-author">{{ c.author }}</span>
              <span class="cm-time">{{ fmtTime(c.time_offset) }}</span>
              <div class="cm-content">{{ c.content }}</div>
            </div>
            <div class="cm-add">
              <el-input v-model="commentText" placeholder="添加批注，可附时间点" @keyup.enter="addComment" />
              <el-button size="small" type="primary" @click="addComment">批注</el-button>
            </div>
          </div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import client from '../api/client';
import MaterialCard from '../components/MaterialCard.vue';

const route = useRoute();
const filters = reactive({ type: '', library: route.meta.library || '', category: '', brand: '', status: '', tag: '', search: '', sort: 'newest' });
const meta = ref({ categories: [], brands: [], statuses: [], authors: [], tags: [] });
const list = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = 60;

const detailVisible = ref(false);
const detail = ref(null);
const detailVideo = ref(null);
const detailMuted = ref(false);
const saving = ref(false);
const commentText = ref('');
const fileInput = ref();

async function loadMeta() {
  meta.value = await client.get('/materials/meta/filters');
}

async function loadList() {
  const params = { page: page.value, pageSize, ...filters };
  const res = await client.get('/materials', { params });
  list.value = res.items;
  total.value = res.total;
}

function reload() { page.value = 1; loadList(); }
function onPage(p) { page.value = p; loadList(); }

watch(() => route.meta.library, (lib) => {
  filters.library = lib || '';
  reload();
});

async function rescan() {
  const res = await client.post('/materials/scan', { library: filters.library });
  ElMessage.success(`扫描完成，命中 ${res.scanned} 个文件`);
  reload();
}

// 上传入库：网页选文件，字节流复制到目标库目录，源文件保留在原处
function pickUpload() {
  const library = filters.library;
  if (!library) {
    ElMessage.warning('请先进入成片库或素材库视图再上传');
    return;
  }
  fileInput.value?.click();
}

async function onUpload(e) {
  const files = e.target.files;
  if (!files?.length) return;
  const library = filters.library;
  if (!library) {
    ElMessage.warning('请先进入成片库或素材库视图再上传');
    e.target.value = '';
    return;
  }
  for (const f of files) {
    const fd = new FormData();
    fd.append('file', f);
    fd.append('library', library);
    await client.post('/materials/upload', fd, { timeout: 300000 });
  }
  ElMessage.success('上传完成');
  e.target.value = '';
  reload();
}

async function openDetail(item) {
  detail.value = await client.get(`/materials/${item.id}`);
  detailMuted.value = false;
  detailVisible.value = true;
}

// 详情播放器：优先有声自动播放；被浏览器自动播放策略拦截时静音兜底，避免停在黑屏
async function tryDetailPlay() {
  const v = detailVideo.value;
  if (!v) return;
  detailMuted.value = false;
  v.muted = false;
  v.volume = 1;
  try {
    await v.play();
  } catch {
    v.muted = true;
    detailMuted.value = true;
    v.play().catch(() => {});
  }
}

// 用户在播放器里手动打开声音后收起静音提示
function onDetailVolume() {
  const v = detailVideo.value;
  if (v && !v.muted) detailMuted.value = false;
}

async function saveDetail() {
  saving.value = true;
  try {
    const d = detail.value;
    await client.put(`/materials/${d.id}`, {
      name: d.name, category: d.category, brand: d.brand, status: d.status,
      author: d.author, note: d.note, tags: d.tags, library: d.library,
    });
    ElMessage.success('已保存');
    detail.value = await client.get(`/materials/${d.id}`);
    loadList();
  } finally { saving.value = false; }
}

async function downloadDetail() {
  const res = await client.get(`/materials/stream/${detail.value.id}`, { responseType: 'blob' });
  const url = URL.createObjectURL(res);
  const a = document.createElement('a');
  a.href = url;
  a.download = detail.value.name;
  a.click();
  URL.revokeObjectURL(url);
}

// 复制素材本机完整路径，到剪映“导入”框粘贴即可选用
async function copyPath() {
  const res = await client.get(`/materials/${detail.value.id}/path`);
  try {
    await navigator.clipboard.writeText(res.path);
    ElMessage.success('路径已复制，可到剪映导入框粘贴');
  } catch {
    ElMessage.warning('自动复制失败，路径：' + res.path);
  }
}

// 在资源管理器中定位文件（仅后端所在电脑有效）
async function openFolder() {
  await client.post(`/materials/${detail.value.id}/open-folder`);
  ElMessage.success('已打开所在文件夹');
}

function onMore(command) {
  if (command === 'copy') copyPath();
  else if (command === 'folder') openFolder();
  else if (command === 'delete') deleteDetail();
}

async function deleteDetail() {
  const d = detail.value;
  try {
    await ElMessageBox.confirm(
      '删除后将同时移除该素材记录和磁盘文件，此操作不可恢复。确认删除？',
      '删除确认',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger' }
    );
  } catch {
    return; // 用户取消
  }
  await client.delete(`/materials/${d.id}`);
  ElMessage.success('已删除');
  detailVisible.value = false;
  detail.value = null;
  loadList();
}

async function addComment() {
  const text = commentText.value.trim();
  if (!text) return;
  await client.post(`/materials/${detail.value.id}/comments`, { content: text, timeOffset: 0 });
  commentText.value = '';
  detail.value = await client.get(`/materials/${detail.value.id}`);
}

function withToken(url) {
  if (!url) return '';
  const t = localStorage.getItem('token') || '';
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(t)}`;
}

function typeLabel(t) { return ({ video: '视频', image: '图片', audio: '音频', doc: '文档' }[t] || t); }
function fmtTime(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60); const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

onMounted(() => { loadMeta(); loadList(); });
</script>

<style scoped>
.library { padding: 24px 32px; }
.filter-bar { display: flex; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 22px; }
.filter-bar .left, .filter-bar .right { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.w-140 { width: 140px; }
.w-150 { width: 150px; }
.w-160 { width: 160px; }
.w-220 { width: 220px; }
.w-full { width: 100%; }

/* 类型分段控件 */
.type-group { background: rgba(118, 118, 128, 0.04); padding: 3px; border-radius: 12px; }
.type-group :deep(.el-radio-button__inner) {
  border: 1px solid transparent; background: transparent; box-shadow: none;
  border-radius: 9px; color: #6e6e73; font-size: 13px; padding: 7px 14px;
}
.type-group :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  background: #fff; color: #0071e3; font-weight: 500; border-color: transparent; box-shadow: none;
}

.grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 20px; }
.empty { padding: 60px 0; }
.pager { display: flex; justify-content: center; margin-top: 22px; }

.detail { display: flex; gap: 22px; align-items: flex-start; }
.player { position: relative; flex: 0 0 auto; height: min(620px, 82vh); aspect-ratio: 9 / 16; background: #000; border-radius: 18px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
.player-video, .player-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 18px; }
.muted-tip { position: absolute; left: 50%; top: 14px; transform: translateX(-50%); padding: 4px 12px; border-radius: 999px; background: rgba(0, 0, 0, 0.6); color: #fff; font-size: 12px; white-space: nowrap; pointer-events: none; backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
.player-audio { width: 100%; }
.placeholder-doc { color: #ccc; }
.info { flex: 1; min-width: 250px; overflow: auto; font-size: 13px; }
.info :deep(.el-descriptions__label), .info :deep(.el-descriptions__content),
.info :deep(.el-form-item__label) { font-size: 13px; }
.meta-form { margin-top: 10px; }
.actions { display: flex; gap: 10px; margin: 12px 0; justify-content: center; }
.comments { margin-top: 12px; border-top: 1px solid rgba(0, 0, 0, 0.08); padding-top: 10px; }
.cm-title { font-size: 14px; margin-bottom: 8px; }
.cm-item { padding: 6px 0; border-bottom: 1px dashed rgba(0, 0, 0, 0.08); }
.cm-author { font-weight: 600; font-size: 13px; }
.cm-time { color: #86868b; font-size: 12px; margin-left: 8px; }
.cm-content { font-size: 13px; margin-top: 2px; }
.cm-add { display: flex; gap: 8px; margin-top: 10px; }

@media (max-width: 1200px) { .grid { grid-template-columns: repeat(4, 1fr); } }
@media (max-width: 900px) { .grid { grid-template-columns: repeat(3, 1fr); } }
@media (max-width: 640px) { .grid { grid-template-columns: repeat(2, 1fr); } }
</style>
