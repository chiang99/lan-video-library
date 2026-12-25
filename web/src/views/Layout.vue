<template>
  <div class="layout">
    <header class="topbar">
      <div class="left">
        <router-link to="/home" class="brand" :title="`返回${siteState.name}首页`">
          <span class="logo-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="26" height="26">
              <defs>
                <linearGradient id="lvLogoGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#0a84ff" />
                  <stop offset="1" stop-color="#00c7be" />
                </linearGradient>
              </defs>
              <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#lvLogoGrad)" />
              <path d="M13 9.6 L23 16 L13 22.4 Z" fill="#fff" />
            </svg>
          </span>
          <span class="logo">{{ siteState.name }}</span>
        </router-link>
        <nav class="nav">
          <router-link to="/finals" class="nav-link" :class="{ active: route.path === '/finals' }">成片库</router-link>
          <router-link to="/materials" class="nav-link" :class="{ active: route.path === '/materials' }">素材库</router-link>
          <router-link v-if="user.role === 'admin'" to="/accounts" class="nav-link" :class="{ active: route.path === '/accounts' }">账号管理</router-link>
        </nav>
      </div>
      <div class="right">
        <el-dropdown @command="onCommand">
          <span class="user">
            <el-avatar :size="28" class="user-avatar" :style="{ background: avatarBg }">{{ (user.displayName || user.username || 'U').slice(0, 1).toUpperCase() }}</el-avatar>
            <span class="uname">{{ user.displayName || user.username }}</span>
            <el-icon><ArrowDown /></el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="user.role === 'admin'" command="settings">系统设置</el-dropdown-item>
              <el-dropdown-item v-if="user.role === 'admin'" command="activity">操作记录</el-dropdown-item>
              <el-dropdown-item command="filterSettings">筛选设置</el-dropdown-item>
              <el-dropdown-item command="password">修改密码</el-dropdown-item>
              <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>
    <el-alert
      v-if="tools && (!tools.ffmpeg || !tools.ffprobe)"
      class="tool-alert"
      type="warning"
      :closable="false"
      show-icon
    >
      未检测到完整的 FFmpeg 工具链，视频封面、时长与分辨率暂不可用；图片素材可正常查看。
    </el-alert>
    <main class="content" :class="{ 'has-tabbar': isMobile }">
      <router-view />
    </main>

    <!-- 手机底部 Tab 栏 -->
    <nav v-if="isMobile" class="tabbar">
      <router-link to="/finals" class="tab-item" :class="{ active: route.path === '/finals' }">
        <el-icon><Film /></el-icon><span>成片库</span>
      </router-link>
      <router-link to="/materials" class="tab-item" :class="{ active: route.path === '/materials' }">
        <el-icon><FolderOpened /></el-icon><span>素材库</span>
      </router-link>
      <router-link v-if="user.role === 'admin'" to="/accounts" class="tab-item" :class="{ active: route.path === '/accounts' }">
        <el-icon><User /></el-icon><span>账号管理</span>
      </router-link>
    </nav>

    <el-dialog v-model="pwdDialog" title="修改密码" :width="isMobile ? '92vw' : '380px'">
      <el-form :model="pwdForm" :label-width="isMobile ? 'auto' : '80px'" :label-position="isMobile ? 'top' : 'right'">
        <el-form-item label="原密码">
          <el-input v-model="pwdForm.oldPassword" type="password" show-password />
        </el-form-item>
        <el-form-item label="新密码">
          <el-input v-model="pwdForm.newPassword" type="password" show-password />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="pwdDialog = false">取消</el-button>
        <el-button type="primary" :loading="pwdLoading" @click="changePassword">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="settingsDialog" title="系统设置" :width="isMobile ? '94vw' : '480px'">
      <el-form :model="settingsForm" :label-width="isMobile ? 'auto' : '100px'" :label-position="isMobile ? 'top' : 'right'">
        <el-form-item label="片库名称">
          <el-input v-model="settingsForm.siteName" maxlength="12" show-word-limit placeholder="片库" @keyup.enter="saveSettings" />
          <div class="settings-help">显示在页面左上角、首页和浏览器标题中，保存后所有账号生效。</div>
        </el-form-item>
        <el-divider class="settings-divider" />
        <el-alert type="info" :closable="false" show-icon class="settings-alert">
          多个目录用英文分号 ; 分隔；保存后自动重新扫描全部目录。
        </el-alert>
        <el-form-item label="成片库目录">
          <el-input v-model="settingsForm.finalRoot" placeholder="如 G:\达人视频ai修改英文版" />
        </el-form-item>
        <el-form-item label="素材库目录">
          <el-input v-model="settingsForm.rawRoot" placeholder="如 G:\拍摄;G:\干净混剪画面" />
        </el-form-item>
        <el-form-item label="上传存储目录">
          <el-input v-model="settingsForm.uploadDir" placeholder="相对项目根目录，如 data/uploads" />
        </el-form-item>
        <el-divider class="settings-divider" />
        <el-form-item label="回收站保留">
          <el-select v-model="settingsForm.trashRetentionDays" class="w-full">
            <el-option label="永久保留，不自动彻底删除" :value="0" />
            <el-option label="7 天" :value="7" />
            <el-option label="30 天" :value="30" />
            <el-option label="90 天" :value="90" />
          </el-select>
          <div class="settings-help">到期后会在扫描或查看回收站时彻底删除磁盘文件；建议选择永久保留并定期手动清理。</div>
        </el-form-item>
        <el-form-item label="数据库备份">
          <div class="backup-row">
            <el-button :loading="backupLoading" @click="createBackup">立即备份</el-button>
            <el-button v-if="latestBackup" @click="downloadLatestBackup">下载最新</el-button>
          </div>
          <div class="settings-help">每天自动备份，保留最近 14 份。{{ latestBackup ? `最新：${latestBackup.name}` : '暂无备份' }}</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="settingsDialog = false">取消</el-button>
        <el-button type="primary" :loading="settingsLoading" @click="saveSettings">保存</el-button>
      </template>
    </el-dialog>

    <!-- 筛选设置：管理员维护有哪些状态筛选项和下拉选项，所有账号各自保存状态显示与排序 -->
    <el-dialog v-model="filterDialog" title="筛选设置" :width="isMobile ? '94vw' : '560px'">
      <div class="fs-tabs">
        <button
          v-for="t in FILTER_TABS"
          :key="t.key"
          type="button"
          class="fs-tab"
          :class="{ on: filterForm.tab === t.key }"
          @click="filterForm.tab = t.key"
        >{{ t.label }}</button>
      </div>

      <!-- 状态 -->
      <template v-if="filterForm.tab === 'status'">
        <div class="fs-tip">
          <template v-if="statusFilterState.isAdmin">设置主页「状态」下拉框里有哪些筛选项。名称与对应状态全局生效；显示与排序按当前账号保存。</template>
          <template v-else>勾选要在主页「状态」下拉框里显示的筛选项，并可调整顺序；仅对当前账号生效。</template>
        </div>
        <div class="fs-list">
          <div v-for="(it, i) in filterForm.statusItems" :key="it.key" class="fs-row" :class="{ off: !it.visible }">
            <div class="fs-row-top">
              <el-checkbox v-model="it.visible" title="在状态下拉框中显示" />
              <el-input
                v-if="statusFilterState.isAdmin"
                v-model="it.label"
                size="small"
                maxlength="20"
                placeholder="显示名称"
                class="fs-label-input"
              />
              <span v-else class="fs-label">{{ it.label }}</span>
              <div class="fs-ops">
                <button type="button" :disabled="i === 0" title="上移" @click="moveFilterItem(i, -1)"><el-icon><ArrowUp /></el-icon></button>
                <button type="button" :disabled="i === filterForm.statusItems.length - 1" title="下移" @click="moveFilterItem(i, 1)"><el-icon><ArrowDown /></el-icon></button>
                <button v-if="statusFilterState.isAdmin && filterForm.statusItems.length > 1" type="button" class="danger" title="删除" @click="removeFilterItem(i)"><el-icon><Delete /></el-icon></button>
              </div>
            </div>
            <div v-if="statusFilterState.isAdmin" class="fs-statuses">
              <el-select v-model="it.statuses" multiple collapse-tags collapse-tags-tooltip placeholder="对应哪些状态（可多选）" size="small" style="width: 100%">
                <el-option v-for="s in statusFilterState.systemStatuses" :key="s" :label="s" :value="s" />
              </el-select>
            </div>
            <div v-else class="fs-statuses-text">{{ it.statuses.join(' / ') }}</div>
          </div>
        </div>
        <el-button v-if="statusFilterState.isAdmin" class="fs-add" size="small" @click="addFilterItem">
          <el-icon><Plus /></el-icon> 添加筛选项
        </el-button>
      </template>

      <!-- 类目 / 品牌 / 标签 -->
      <template v-else>
        <div class="fs-tip">
          <template v-if="statusFilterState.isAdmin">设置主页「{{ currentTabLabel }}」下拉框里有哪些选项，保存后对所有账号生效；素材中已有的值会自动出现在下拉里。</template>
          <template v-else>「{{ currentTabLabel }}」下拉框的选项由管理员在筛选设置中维护。</template>
        </div>
        <div class="fs-list">
          <div v-for="(it, i) in currentListItems" :key="it.uid" class="fs-row fs-row-simple">
            <div class="fs-row-top">
              <el-input
                v-if="statusFilterState.isAdmin"
                v-model="it.label"
                size="small"
                maxlength="30"
                :placeholder="`${currentTabLabel}选项名称`"
                class="fs-label-input"
              />
              <span v-else class="fs-label">{{ it.label }}</span>
              <div v-if="statusFilterState.isAdmin" class="fs-ops">
                <button type="button" :disabled="i === 0" title="上移" @click="moveListItem(i, -1)"><el-icon><ArrowUp /></el-icon></button>
                <button type="button" :disabled="i === currentListItems.length - 1" title="下移" @click="moveListItem(i, 1)"><el-icon><ArrowDown /></el-icon></button>
                <button type="button" class="danger" title="删除" @click="removeListItem(i)"><el-icon><Delete /></el-icon></button>
              </div>
            </div>
          </div>
          <div v-if="!currentListItems.length" class="fs-empty">暂无{{ currentTabLabel }}选项</div>
        </div>
        <el-button v-if="statusFilterState.isAdmin" class="fs-add" size="small" @click="addListItem">
          <el-icon><Plus /></el-icon> 新建{{ currentTabLabel }}选项
        </el-button>
      </template>

      <template #footer>
        <el-button @click="filterDialog = false">取消</el-button>
        <el-button type="primary" :loading="filterSaving" @click="saveFilterSettings">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import client from '../api/client';
import { useIsMobile } from '../composables/useMobile';
import {
  loadStatusFilters,
  saveStatusFilterOptions,
  saveStatusFilterPrefs,
  statusFilterState,
} from '../utils/statusFilters';
import {
  LIST_KINDS,
  LIST_LABELS,
  filterListState,
  loadFilterLists,
  saveFilterList,
} from '../utils/filterLists';
import { applySiteTitle, setSiteName, siteState } from '../utils/site';
import { withToken } from '../utils/media';

const route = useRoute();
const router = useRouter();
const isMobile = useIsMobile();
const user = computed(() => JSON.parse(localStorage.getItem('user') || '{}'));

// 头像底色：按用户 id 取一组苹果风渐变色
const AVATAR_GRADS = [
  'linear-gradient(135deg, #0a84ff, #5e5ce6)',
  'linear-gradient(135deg, #ff9f0a, #ff375f)',
  'linear-gradient(135deg, #30d158, #00c7be)',
  'linear-gradient(135deg, #bf5af2, #ff375f)',
  'linear-gradient(135deg, #64d2ff, #0a84ff)',
  'linear-gradient(135deg, #ffd60a, #ff9f0a)',
];
const avatarBg = computed(() => AVATAR_GRADS[(Number(user.value.id) || 0) % AVATAR_GRADS.length]);

const pwdDialog = ref(false);
const pwdLoading = ref(false);
const pwdForm = reactive({ oldPassword: '', newPassword: '' });

const settingsDialog = ref(false);
const settingsLoading = ref(false);
const settingsForm = reactive({ siteName: '片库', finalRoot: '', rawRoot: '', uploadDir: 'data/uploads', trashRetentionDays: 7 });
const backups = ref([]);
const backupLoading = ref(false);
const latestBackup = computed(() => backups.value[0] || null);
const tools = ref(null);

async function loadTools() {
  try {
    const s = await client.get('/settings');
    tools.value = s.tools || null;
    setSiteName(s.siteName);
  } catch {
    tools.value = null;
  }
}
onMounted(loadTools);

function onCommand(cmd) {
  if (cmd === 'logout') {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    router.push('/login');
  } else if (cmd === 'password') {
    pwdDialog.value = true;
  } else if (cmd === 'settings') {
    openSettings();
  } else if (cmd === 'filterSettings') {
    openFilterSettings();
  } else if (cmd === 'activity') {
    router.push('/activity');
  }
}

// ---------- 筛选设置 ----------
const FILTER_TABS = [
  { key: 'status', label: '状态' },
  ...LIST_KINDS.map((k) => ({ key: k, label: LIST_LABELS[k] })),
];
const filterDialog = ref(false);
const filterSaving = ref(false);
let listUid = 0;
const filterForm = reactive({
  tab: 'status',
  statusItems: [],
  lists: { category: [], brand: [], tag: [] },
});
const currentTabLabel = computed(() => LIST_LABELS[filterForm.tab] || '');
const currentListItems = computed(() => filterForm.lists[filterForm.tab] || []);

async function openFilterSettings() {
  await Promise.all([loadStatusFilters(true), loadFilterLists(true)]);
  const opts = statusFilterState.options || [];
  const prefs = statusFilterState.prefs || {};
  const orderKeys = (prefs.order || []).filter((k) => opts.some((o) => o.key === k));
  const rest = opts.filter((o) => !orderKeys.includes(o.key)).map((o) => o.key);
  const hidden = new Set(prefs.hidden || []);
  filterForm.statusItems = [...orderKeys, ...rest].map((k) => {
    const o = opts.find((x) => x.key === k);
    return { key: o.key, label: o.label, statuses: [...o.statuses], visible: !hidden.has(o.key) };
  });
  for (const k of LIST_KINDS) {
    filterForm.lists[k] = (filterListState.lists[k] || []).map((label) => ({ uid: ++listUid, label }));
  }
  filterForm.tab = 'status';
  filterDialog.value = true;
}

function addFilterItem() {
  filterForm.statusItems.push({ key: `opt_${Date.now().toString(36)}`, label: '', statuses: [], visible: true });
}
function removeFilterItem(i) {
  filterForm.statusItems.splice(i, 1);
}
function moveFilterItem(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= filterForm.statusItems.length) return;
  const arr = filterForm.statusItems;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

function addListItem() {
  const arr = filterForm.lists[filterForm.tab];
  if (!arr) return;
  arr.push({ uid: ++listUid, label: '' });
}
function removeListItem(i) {
  currentListItems.value.splice(i, 1);
}
function moveListItem(i, dir) {
  const arr = currentListItems.value;
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

async function saveFilterSettings() {
  const isAdmin = statusFilterState.isAdmin;
  if (isAdmin && filterForm.tab === 'status') {
    const invalid = filterForm.statusItems.find((it) => !it.label.trim() || !it.statuses.length);
    if (invalid) {
      ElMessage.warning('每个筛选项都需要填写名称并选择至少一个对应状态');
      return;
    }
  }
  filterSaving.value = true;
  try {
    if (isAdmin) {
      await saveStatusFilterOptions(
        filterForm.statusItems.map((it) => ({ key: it.key, label: it.label.trim(), statuses: [...it.statuses] }))
      );
      for (const k of LIST_KINDS) {
        const options = filterForm.lists[k]
          .map((it) => it.label.trim())
          .filter((v, i, arr) => v && arr.indexOf(v) === i);
        await saveFilterList(k, options);
      }
    }
    await saveStatusFilterPrefs({
      order: filterForm.statusItems.map((it) => it.key),
      hidden: filterForm.statusItems.filter((it) => !it.visible).map((it) => it.key),
    });
    ElMessage.success('筛选设置已保存');
    filterDialog.value = false;
  } catch {
    // 拦截器已提示错误
  } finally {
    filterSaving.value = false;
  }
}

async function openSettings() {
  settingsDialog.value = true;
  try {
    const s = await client.get('/settings');
    settingsForm.siteName = s.siteName || '片库';
    settingsForm.finalRoot = s.finalRoot || '';
    settingsForm.rawRoot = s.rawRoot || '';
    settingsForm.uploadDir = s.uploadDir || 'data/uploads';
    settingsForm.trashRetentionDays = s.trashRetentionDays ?? 7;
    backups.value = s.backups || [];
    tools.value = s.tools || null;
  } catch {
    // 拦截器已提示
  }
}

async function saveSettings() {
  const siteName = settingsForm.siteName.trim();
  if (!siteName || Array.from(siteName).length > 12) {
    ElMessage.warning('片库名称需为 1–12 个字符');
    return;
  }
  settingsLoading.value = true;
  try {
    const res = await client.put('/settings', { ...settingsForm, siteName });
    setSiteName(res.siteName || siteName);
    applySiteTitle(route);
    if (res.missing?.length) {
      ElMessage.warning(`目录不存在：${res.missing.join('、')}`);
    } else {
      ElMessage.success('系统设置已保存，正在重新扫描');
    }
    await client.post('/materials/scan', {});
    settingsDialog.value = false;
    router.replace(route.fullPath);
  } finally {
    settingsLoading.value = false;
  }
}

async function createBackup() {
  backupLoading.value = true;
  try {
    const res = await client.post('/settings/backups');
    ElMessage.success(res.message || '数据库备份完成');
    const list = await client.get('/settings/backups');
    backups.value = list.items || [];
  } finally {
    backupLoading.value = false;
  }
}
function downloadLatestBackup() {
  if (!latestBackup.value) return;
  const a = document.createElement('a');
  a.href = withToken(`/api/settings/backups/${encodeURIComponent(latestBackup.value.name)}/download`);
  a.download = latestBackup.value.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function changePassword() {
  pwdLoading.value = true;
  try {
    await client.post('/auth/change-password', pwdForm);
    ElMessage.success('密码已更新，请重新登录');
    pwdDialog.value = false;
    pwdForm.oldPassword = '';
    pwdForm.newPassword = '';
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    router.push('/login');
  } finally {
    pwdLoading.value = false;
  }
}
</script>

<style scoped>
.layout { height: 100%; display: flex; flex-direction: column; background: var(--app-bg); }
.topbar {
  height: 56px; flex-shrink: 0;
  background: var(--app-topbar);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  border-bottom: 1px solid var(--app-sep);
  display: flex; align-items: center; justify-content: space-between; padding: 0 32px;
  position: relative; z-index: 10;
}
.left { display: flex; align-items: center; gap: 22px; min-width: 0; }
.brand { display: flex; align-items: center; gap: 8px; text-decoration: none; flex-shrink: 0; }
.logo-mark { display: inline-flex; width: 26px; height: 26px; border-radius: 8px; box-shadow: 0 2px 6px rgba(0, 113, 227, 0.3); }
.logo { font-size: 17px; font-weight: 700; letter-spacing: -0.01em; color: var(--app-text); white-space: nowrap; }
.nav { display: flex; align-items: center; gap: 4px; background: var(--app-nav-bg); padding: 4px; border-radius: 999px; }
.nav-link {
  display: flex; align-items: center; justify-content: center;
  height: 34px; padding: 0 16px; border-radius: 999px;
  color: var(--app-text-2); font-size: 14px; text-decoration: none;
  white-space: nowrap; flex-shrink: 0;
  transition: background 0.18s, color 0.18s, box-shadow 0.18s, transform 0.18s;
}
.nav-link.active {
  background: var(--app-pill); color: #0071e3; font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12), 0 4px 12px rgba(0, 0, 0, 0.08);
  transform: scale(1.03);
}
@media (hover: hover) {
  .nav-link:not(.active):hover { color: var(--app-text); }
}
.right .user { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.user-avatar { color: #fff; font-weight: 600; font-size: 13px; }
.uname { font-size: 13px; color: var(--app-text-2); }
.tool-alert { margin: 12px 32px 0; border-radius: 14px; flex-shrink: 0; }
.content { flex: 1; overflow: auto; }

/* 系统设置 */
.settings-help { margin-top: 6px; font-size: 11.5px; line-height: 1.55; color: var(--app-text-3); }
.settings-divider { margin: 8px 0 18px; }
.settings-alert { margin-bottom: 16px; }
.backup-row { display: flex; gap: 8px; flex-wrap: wrap; }
.w-full { width: 100%; }

/* 筛选设置弹窗 */
.fs-tabs {
  display: flex; gap: 4px; padding: 4px; margin-bottom: 12px;
  background: var(--app-nav-bg); border-radius: 12px;
}
.fs-tab {
  flex: 1; height: 32px; border: 0; border-radius: 9px; background: transparent;
  color: var(--app-text-2); font-size: 13.5px; font-weight: 500; cursor: pointer;
  transition: background 0.18s, color 0.18s, box-shadow 0.18s;
}
.fs-tab:hover { color: var(--app-text); }
.fs-tab.on {
  background: var(--app-pill); color: #0071e3; font-weight: 600;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1), 0 2px 8px rgba(0, 0, 0, 0.06);
}
.fs-empty { padding: 22px 0; text-align: center; font-size: 13px; color: var(--app-text-3); }
.fs-tip { font-size: 12.5px; line-height: 1.6; color: var(--app-text-3); margin-bottom: 12px; }
.fs-list { display: flex; flex-direction: column; gap: 8px; max-height: 52vh; overflow: auto; padding-right: 2px; }
.fs-row { border: 1px solid var(--app-sep); border-radius: 12px; padding: 10px 12px; background: var(--app-card); transition: opacity 0.15s; }
.fs-row.off { opacity: 0.55; }
.fs-row-top { display: flex; align-items: center; gap: 8px; }
.fs-label-input { flex: 1; }
.fs-label { flex: 1; font-size: 14px; font-weight: 500; color: var(--app-text); }
.fs-ops { display: flex; align-items: center; gap: 2px; flex-shrink: 0; }
.fs-ops button {
  width: 26px; height: 26px; border: 0; border-radius: 8px; background: transparent; color: var(--app-text-2);
  display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
}
.fs-ops button:hover:not(:disabled) { background: var(--app-fill); color: var(--app-text); }
.fs-ops button:disabled { opacity: 0.3; cursor: default; }
.fs-ops button.danger:hover { color: #ff3b30; background: rgba(255, 59, 48, 0.1); }
.fs-statuses { margin-top: 8px; }
.fs-statuses-text { margin-top: 4px; font-size: 12px; color: var(--app-text-3); }
.fs-add { margin-top: 10px; }

/* 手机底部 Tab 栏 */
.tabbar {
  display: none;
}
@media (max-width: 768px) {
  .topbar { height: 52px; padding: 0 12px; }
  .left { gap: 10px; }
  .logo { font-size: 16px; }
  .nav { display: none; }
  .uname { display: none; }
  .right .user { gap: 4px; padding: 4px 0; }
  .tool-alert { margin: 8px 12px 0; border-radius: 12px; }
  .content { -webkit-overflow-scrolling: touch; }
  .content.has-tabbar { padding-bottom: calc(56px + env(safe-area-inset-bottom)); }

  .tabbar {
    display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 800;
    padding: 6px 10px calc(6px + env(safe-area-inset-bottom));
    background: var(--app-topbar);
    backdrop-filter: saturate(180%) blur(22px);
    -webkit-backdrop-filter: saturate(180%) blur(22px);
    border-top: 1px solid var(--app-sep);
  }
  .tab-item {
    flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
    height: 44px; border-radius: 12px; text-decoration: none;
    color: var(--app-text-3); font-size: 11px; font-weight: 500;
    transition: color 0.15s, background 0.15s;
  }
  .tab-item .el-icon { font-size: 20px; }
  .tab-item.active { color: #0071e3; font-weight: 600; }
  .tab-item:active { background: var(--app-fill); }
}
</style>