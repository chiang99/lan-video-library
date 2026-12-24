<template>
  <div class="layout">
    <header class="topbar">
      <div class="left">
        <span class="logo">素材库</span>
        <nav class="nav">
          <router-link to="/finals" class="nav-link" :class="{ active: route.path === '/finals' }">成片库</router-link>
          <router-link to="/materials" class="nav-link" :class="{ active: route.path === '/materials' }">素材库</router-link>
          <router-link v-if="user.role === 'admin'" to="/accounts" class="nav-link" :class="{ active: route.path === '/accounts' }">账号管理</router-link>
        </nav>
      </div>
      <div class="right">
        <el-dropdown @command="onCommand">
          <span class="user">
            <el-avatar :size="28">{{ (user.displayName || user.username || 'U').slice(0, 1) }}</el-avatar>
            <span class="uname">{{ user.displayName || user.username }}</span>
            <el-icon><ArrowDown /></el-icon>
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="user.role === 'admin'" command="settings">目录设置</el-dropdown-item>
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
    <main class="content">
      <router-view />
    </main>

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

    <el-dialog v-model="settingsDialog" title="目录设置" :width="isMobile ? '94vw' : '480px'">
      <el-alert type="info" :closable="false" show-icon style="margin-bottom: 12px">
        多个目录用英文分号 ; 分隔；保存后自动重新扫描全部目录。
      </el-alert>
      <el-form :model="settingsForm" :label-width="isMobile ? 'auto' : '100px'" :label-position="isMobile ? 'top' : 'right'">
        <el-form-item label="成片库目录">
          <el-input v-model="settingsForm.finalRoot" placeholder="如 G:\达人视频ai修改英文版" />
        </el-form-item>
        <el-form-item label="素材库目录">
          <el-input v-model="settingsForm.rawRoot" placeholder="如 G:\拍摄;G:\干净混剪画面" />
        </el-form-item>
        <el-form-item label="上传存储目录">
          <el-input v-model="settingsForm.uploadDir" placeholder="相对项目根目录，如 data/uploads" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="settingsDialog = false">取消</el-button>
        <el-button type="primary" :loading="settingsLoading" @click="saveSettings">保存并扫描</el-button>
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

const route = useRoute();
const router = useRouter();
const isMobile = useIsMobile();
const user = computed(() => JSON.parse(localStorage.getItem('user') || '{}'));

const pwdDialog = ref(false);
const pwdLoading = ref(false);
const pwdForm = reactive({ oldPassword: '', newPassword: '' });

const settingsDialog = ref(false);
const settingsLoading = ref(false);
const settingsForm = reactive({ finalRoot: '', rawRoot: '', uploadDir: 'data/uploads' });
const tools = ref(null);

async function loadTools() {
  try {
    const s = await client.get('/settings');
    tools.value = s.tools || null;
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
  }
}

async function openSettings() {
  settingsDialog.value = true;
  try {
    const s = await client.get('/settings');
    settingsForm.finalRoot = s.finalRoot || '';
    settingsForm.rawRoot = s.rawRoot || '';
    settingsForm.uploadDir = s.uploadDir || 'data/uploads';
    tools.value = s.tools || null;
  } catch (e) {
    // 拦截器已提示
  }
}

async function saveSettings() {
  settingsLoading.value = true;
  try {
    const res = await client.put('/settings', settingsForm);
    if (res.missing?.length) {
      ElMessage.warning(`目录不存在：${res.missing.join('、')}`);
    } else {
      ElMessage.success('目录设置已保存，正在重新扫描');
    }
    await client.post('/materials/scan', {});
    settingsDialog.value = false;
    router.replace(route.fullPath);
  } finally {
    settingsLoading.value = false;
  }
}

async function changePassword() {
  pwdLoading.value = true;
  try {
    await client.post('/auth/change-password', pwdForm);
    ElMessage.success('密码已更新');
    pwdDialog.value = false;
    pwdForm.oldPassword = '';
    pwdForm.newPassword = '';
  } finally {
    pwdLoading.value = false;
  }
}
</script>

<style scoped>
.layout { height: 100%; display: flex; flex-direction: column; }
.topbar {
  height: 56px;
  background: rgba(251, 251, 253, 0.72);
  backdrop-filter: saturate(180%) blur(20px);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  display: flex; align-items: center; justify-content: space-between; padding: 0 32px;
}
.left { display: flex; align-items: center; gap: 26px; }
.logo { font-size: 17px; font-weight: 600; letter-spacing: -0.01em; color: #1d1d1f; white-space: nowrap; flex-shrink: 0; }
.nav { display: flex; align-items: center; gap: 4px; }
.nav-link {
  display: flex; align-items: center; justify-content: center;
  height: 40px; padding: 0 18px; border-radius: 999px;
  color: #6e6e73; font-size: 14px; text-decoration: none;
  white-space: nowrap; flex-shrink: 0;
  transition: background 0.18s, color 0.18s, transform 0.18s;
}
.nav-link.active { background: #fff; color: #0071e3; font-weight: 600; transform: scale(1.04); }
@media (hover: hover) {
  .nav-link:not(.active):hover { color: #1d1d1f; }
}
.right .user { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.uname { font-size: 13px; color: #6e6e73; }
.tool-alert { margin: 12px 32px 0; border-radius: 14px; }
.content { flex: 1; overflow: auto; }

/* 手机显示（宽度 ≤ 768px）：顶栏收紧，导航始终单行 */
@media (max-width: 768px) {
  .topbar { height: 52px; padding: 0 12px; }
  .left { gap: 10px; min-width: 0; }
  .logo { font-size: 15px; }
  .nav { gap: 2px; }
  .nav-link { height: 34px; padding: 0 10px; font-size: 13px; }
  .nav-link.active { transform: none; }
  .uname { display: none; }
  .right .user { gap: 4px; padding: 4px 0; }
  .tool-alert { margin: 8px 12px 0; border-radius: 12px; }
  .content { -webkit-overflow-scrolling: touch; }
}
</style>
