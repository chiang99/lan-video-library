<template>
  <div class="activity-page">
    <div class="activity-head">
      <div>
        <div class="activity-title">操作记录 <span>共 {{ total }} 条</span></div>
        <div class="activity-sub">追踪素材、账号和系统设置的关键变更</div>
      </div>
      <el-button @click="load">刷新</el-button>
    </div>
    <div class="activity-filters">
      <el-select v-model="action" placeholder="全部操作" clearable class="action-filter" @change="search">
        <el-option v-for="a in actions" :key="a" :label="a" :value="a" />
      </el-select>
      <el-input v-model="keyword" placeholder="搜索操作人、素材或内容" clearable class="keyword-filter" @keyup.enter="search" @clear="search" />
      <el-button type="primary" plain @click="search">查询</el-button>
    </div>

    <el-skeleton v-if="loading" :rows="8" animated />
    <el-empty v-else-if="!items.length" description="暂无操作记录" />
    <template v-else>
      <el-table v-if="!isMobile" :data="items" class="activity-table">
        <el-table-column prop="createdAt" label="时间" width="170" />
        <el-table-column prop="username" label="操作人" width="120" show-overflow-tooltip />
        <el-table-column label="操作" width="160">
          <template #default="{ row }"><el-tag :type="actionType(row.action)" effect="light" round>{{ row.action }}</el-tag></template>
        </el-table-column>
        <el-table-column prop="materialName" label="素材" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">{{ row.materialName || '—' }}</template>
        </el-table-column>
        <el-table-column label="详细内容" min-width="280" show-overflow-tooltip>
          <template #default="{ row }">{{ detailText(row.detail) }}</template>
        </el-table-column>
      </el-table>
      <div v-else class="activity-cards">
        <article v-for="row in items" :key="row.id" class="activity-card">
          <div class="ac-top"><el-tag :type="actionType(row.action)" size="small" effect="light" round>{{ row.action }}</el-tag><time>{{ row.createdAt }}</time></div>
          <div class="ac-user">{{ row.username || '系统' }}</div>
          <div v-if="row.materialName" class="ac-material">{{ row.materialName }}</div>
          <div v-if="detailText(row.detail)" class="ac-detail">{{ detailText(row.detail) }}</div>
        </article>
      </div>
      <div class="activity-pager">
        <el-pagination background layout="prev, pager, next" :total="total" :page-size="pageSize" :current-page="page" @current-change="onPage" />
      </div>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import client from '../api/client';
import { useIsMobile } from '../composables/useMobile';

const isMobile = useIsMobile();
const items = ref([]);
const actions = ref([]);
const total = ref(0);
const page = ref(1);
const pageSize = 40;
const action = ref('');
const keyword = ref('');
const loading = ref(false);

const LABELS = {
  name: '名称', status: '状态', category: '类目', brand: '品牌', library: '所属库',
  username: '账号', role: '角色', siteName: '片库名称', trashRetentionDays: '回收站保留天数',
  action: '类型', value: '内容', count: '数量', scope: '范围', size: '大小', jobId: '任务',
  timeOffset: '时间点', commentId: '批注',
};
function actionType(value) {
  if (/删除/.test(value)) return 'danger';
  if (/上传|还原|备份/.test(value)) return 'success';
  if (/扫描|编辑|移动|重置/.test(value)) return 'warning';
  return 'info';
}
function detailText(raw) {
  if (!raw) return '';
  let value = raw;
  if (typeof raw === 'string') {
    try { value = JSON.parse(raw); } catch { return raw; }
  }
  if (!value || typeof value !== 'object') return String(value ?? '');
  if (value.before && value.after) {
    const parts = [];
    for (const key of Object.keys(value.after)) {
      const before = value.before[key];
      const after = value.after[key];
      if (JSON.stringify(before) !== JSON.stringify(after)) parts.push(`${LABELS[key] || key}：${before || '空'} → ${after || '空'}`);
    }
    return parts.join('；') || '保存素材信息';
  }
  return Object.entries(value).filter(([key]) => !['ids', 'jobId', 'commentId'].includes(key)).map(([key, v]) => {
    const text = key === 'library' ? ({ final: '成片库', raw: '素材库' }[v] || v) : v;
    return `${LABELS[key] || key}：${text}`;
  }).join('；');
}
async function load() {
  loading.value = true;
  try {
    const res = await client.get('/activity', { params: { page: page.value, pageSize, action: action.value, search: keyword.value } });
    items.value = res.items || [];
    actions.value = res.actions || [];
    total.value = res.total || 0;
  } finally {
    loading.value = false;
  }
}
function search() { page.value = 1; load(); }
function onPage(value) { page.value = value; load(); }
onMounted(load);
</script>

<style scoped>
.activity-page { padding: 22px 32px 50px; }
.activity-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.activity-title { font-size: 22px; font-weight: 700; color: var(--app-text); }
.activity-title span { margin-left: 6px; font-size: 13px; font-weight: 500; color: var(--app-text-3); }
.activity-sub { margin-top: 4px; font-size: 12px; color: var(--app-text-3); }
.activity-filters { display: flex; gap: 10px; margin-bottom: 16px; }
.action-filter { width: 180px; }
.keyword-filter { width: min(340px, 100%); }
.activity-table { width: 100%; border-radius: 14px; overflow: hidden; }
.activity-pager { display: flex; justify-content: center; margin-top: 20px; }
.activity-cards { display: flex; flex-direction: column; gap: 10px; }
.activity-card { padding: 14px; border: 1px solid var(--app-card-border); border-radius: 14px; background: var(--app-card); }
.ac-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.ac-top time { font-size: 11px; color: var(--app-text-3); }
.ac-user { margin-top: 10px; font-size: 14px; font-weight: 600; color: var(--app-text); }
.ac-material { margin-top: 5px; font-size: 13px; color: var(--app-text-2); overflow-wrap: anywhere; }
.ac-detail { margin-top: 7px; font-size: 12px; line-height: 1.6; color: var(--app-text-3); overflow-wrap: anywhere; }
@media (max-width: 768px) {
  .activity-page { padding: 14px 12px 30px; }
  .activity-title { font-size: 20px; }
  .activity-sub { display: none; }
  .activity-filters { flex-wrap: wrap; gap: 8px; }
  .action-filter { width: calc(45% - 4px); }
  .keyword-filter { width: calc(55% - 4px); }
  .activity-filters .el-button { width: 100%; }
  .activity-pager { overflow-x: auto; justify-content: flex-start; }
}
</style>
