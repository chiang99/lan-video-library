<template>
  <div class="accounts">
    <div class="bar">
      <div class="bar-title">账号管理 <span class="bar-count">共 {{ users.length }} 个</span></div>
      <el-button type="primary" @click="openCreate"><el-icon><Plus /></el-icon> 新增账号</el-button>
    </div>

    <!-- 桌面与手机统一为圆角卡片网格 -->
    <div class="user-grid">
      <div v-for="row in users" :key="row.id" class="user-card">
        <div class="uc-top">
          <el-avatar :size="42" class="uc-avatar" :style="{ background: avatarBg(row.id) }">
            {{ (row.display_name || row.username || 'U').slice(0, 1).toUpperCase() }}
          </el-avatar>
          <div class="uc-main">
            <div class="uc-name">
              {{ row.display_name || row.username }}
              <span class="uc-acc">@{{ row.username }}</span>
              <span v-if="row.id === currentUserId" class="uc-me">我</span>
            </div>
            <div class="uc-sub">ID {{ row.id }} · 最近登录 {{ fmtRelative(row.last_login) }}</div>
          </div>
        </div>
        <div class="uc-tags">
          <el-tag size="small" :type="row.role === 'admin' ? 'danger' : 'info'" effect="light" round>{{ row.role === 'admin' ? '管理员' : '普通用户' }}</el-tag>
          <el-tag size="small" :type="row.status === 'active' ? 'success' : 'warning'" effect="light" round>{{ row.status === 'active' ? '启用' : '禁用' }}</el-tag>
        </div>
        <div class="uc-actions">
          <el-button size="small" @click="openEdit(row)">编辑</el-button>
          <el-button size="small" @click="openReset(row)">重置密码</el-button>
          <el-button size="small" type="danger" plain :disabled="row.id === currentUserId" :title="row.id === currentUserId ? '不能删除当前登录账号' : ''" @click="remove(row)">删除</el-button>
        </div>
      </div>
    </div>

    <el-dialog v-model="dlg" :title="editing.id ? '编辑账号' : '新增账号'" :width="isMobile ? '92vw' : '420px'">
      <el-form :model="editing" :label-width="isMobile ? 'auto' : '80px'" :label-position="isMobile ? 'top' : 'right'">
        <el-form-item label="账号">
          <el-input v-model="editing.username" :disabled="!!editing.id" placeholder="3-30 位字母/数字" />
        </el-form-item>
        <el-form-item label="姓名">
          <el-input v-model="editing.displayName" />
        </el-form-item>
        <el-form-item label="角色">
          <el-select v-model="editing.role" class="w-full">
            <el-option label="普通用户" value="user" />
            <el-option label="管理员" value="admin" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="!editing.id" label="密码">
          <el-input v-model="editing.password" type="password" show-password placeholder="至少 6 位" />
        </el-form-item>
        <el-form-item label="状态">
          <el-select v-model="editing.status" class="w-full">
            <el-option label="启用" value="active" />
            <el-option label="禁用" value="disabled" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dlg = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import client from '../api/client';
import { useIsMobile } from '../composables/useMobile';
import { fmtRelative } from '../utils/format';

const isMobile = useIsMobile();
const users = ref([]);
const dlg = ref(false);
const saving = ref(false);
const currentUserId = JSON.parse(localStorage.getItem('user') || '{}').id;
const editing = reactive({ id: null, username: '', displayName: '', role: 'user', password: '', status: 'active' });

// 头像渐变底色：按账号 id 取色，与顶栏一致
const AVATAR_GRADS = [
  'linear-gradient(135deg, #0a84ff, #5e5ce6)',
  'linear-gradient(135deg, #ff9f0a, #ff375f)',
  'linear-gradient(135deg, #30d158, #00c7be)',
  'linear-gradient(135deg, #bf5af2, #ff375f)',
  'linear-gradient(135deg, #64d2ff, #0a84ff)',
  'linear-gradient(135deg, #ffd60a, #ff9f0a)',
];
function avatarBg(id) { return AVATAR_GRADS[(Number(id) || 0) % AVATAR_GRADS.length]; }

async function load() {
  const res = await client.get('/accounts/users');
  users.value = res.users;
}

function openCreate() {
  Object.assign(editing, { id: null, username: '', displayName: '', role: 'user', password: '', status: 'active' });
  dlg.value = true;
}

function openEdit(row) {
  Object.assign(editing, { id: row.id, username: row.username, displayName: row.display_name, role: row.role, password: '', status: row.status });
  dlg.value = true;
}

async function save() {
  saving.value = true;
  try {
    if (editing.id) {
      await client.put(`/accounts/users/${editing.id}`, {
        role: editing.role, displayName: editing.displayName, status: editing.status,
      });
    } else {
      await client.post('/accounts/users', editing);
    }
    ElMessage.success('已保存');
    dlg.value = false;
    load();
  } finally { saving.value = false; }
}

async function openReset(row) {
  let value = '';
  try {
    const r = await ElMessageBox.prompt('输入新密码（至少 6 位）', `重置密码 - ${row.username}`, {
      inputType: 'password',
      confirmButtonText: '确定', cancelButtonText: '取消',
      inputPattern: /^.{6,}$/,
      inputErrorMessage: '密码至少 6 位',
    });
    value = r.value;
  } catch { return; }
  await client.post(`/accounts/users/${row.id}/reset-password`, { password: value });
  ElMessage.success('密码已重置');
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(`确认删除账号「${row.username}」？删除后该账号无法登录。`, '删除账号', {
      type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消', confirmButtonClass: 'el-button--danger',
    });
  } catch { return; }
  await client.delete(`/accounts/users/${row.id}`);
  ElMessage.success('已删除');
  load();
}

onMounted(load);
</script>

<style scoped>
.accounts { padding: 22px 32px 40px; }
.bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.bar-title { font-size: 20px; font-weight: 700; letter-spacing: -0.01em; color: var(--app-text); }
.bar-count { font-size: 13px; font-weight: 500; color: var(--app-text-3); margin-left: 6px; }
.w-full { width: 100%; }

.user-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 16px; }
.user-card {
  background: var(--app-card);
  border: 1px solid var(--app-card-border);
  border-radius: 18px;
  padding: 16px 16px 14px;
  box-shadow: var(--app-shadow);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.user-card:hover { transform: translateY(-2px); box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08), 0 16px 36px rgba(0, 0, 0, 0.1); }
.uc-top { display: flex; align-items: center; gap: 12px; }
.uc-avatar { flex: 0 0 auto; color: #fff; font-weight: 700; font-size: 17px; }
.uc-main { flex: 1; min-width: 0; }
.uc-name { font-size: 15px; font-weight: 600; color: var(--app-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.uc-acc { font-weight: 400; font-size: 12px; color: var(--app-text-3); margin-left: 6px; }
.uc-me {
  display: inline-block; margin-left: 6px; padding: 0 6px; border-radius: 999px;
  background: rgba(0, 113, 227, 0.12); color: #0071e3; font-size: 11px; font-weight: 600; line-height: 1.6; vertical-align: 1px;
}
.uc-sub { font-size: 12px; color: var(--app-text-3); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.uc-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 12px; }
.uc-actions { display: flex; gap: 8px; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--app-sep); }
.uc-actions .el-button { flex: 1; margin-left: 0; }

@media (max-width: 768px) {
  .accounts { padding: 12px 12px 24px; }
  .bar { margin-bottom: 12px; }
  .bar-title { font-size: 19px; }
  .user-grid { grid-template-columns: 1fr; gap: 10px; }
  .user-card:hover { transform: none; box-shadow: var(--app-shadow); }
}
</style>