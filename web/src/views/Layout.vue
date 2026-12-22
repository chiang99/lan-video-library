<template>
  <div class="layout">
    <header class="topbar">
      <div class="left">
        <span class="logo">素材库</span>
        <el-menu mode="horizontal" :ellipsis="false" :default-active="route.path" class="nav" router>
          <el-menu-item index="/finals">成片库</el-menu-item>
          <el-menu-item index="/materials">素材库</el-menu-item>
          <el-menu-item v-if="user.role === 'admin'" index="/accounts">账号管理</el-menu-item>
        </el-menu>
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
    <main class="content">
      <router-view />
    </main>

    <el-dialog v-model="pwdDialog" title="修改密码" width="380px">
      <el-form :model="pwdForm" label-width="80px">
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

    <el-dialog v-model="settingsDialog" title="目录设置" width="480px">
      <el-alert type="info" :closable="false" show-icon style="margin-bottom: 12px">
        多个目录用英文分号 ; 分隔；保存后自动重新扫描全部目录。
      </el-alert>
      <el-form :model="settingsForm" label-width="100px">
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
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import client from '../api/client';

const route = useRoute();
const router = useRouter();
const user = computed(() => JSON.parse(localStorage.getItem('user') || '{}'));

const pwdDialog = ref(false);
const pwdLoading = ref(false);
const pwdForm = reactive({ oldPassword: '', newPassword: '' });

const settingsDialog = ref(false);
const settingsLoading = ref(false);
const settingsForm = reactive({ finalRoot: '', rawRoot: '', uploadDir: 'data/uploads' });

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
  height: 56px; background: #fff; border-bottom: 1px solid #ebedf0;
  display: flex; align-items: center; justify-content: space-between; padding: 0 20px;
}
.left { display: flex; align-items: center; gap: 24px; }
.logo { font-size: 18px; font-weight: 700; color: #1f3a5f; }
.nav { border-bottom: none; flex: 1; }
.nav :deep(.el-menu-item) { border-bottom: none; }
.right .user { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.uname { font-size: 14px; }
.content { flex: 1; overflow: auto; }
</style>
