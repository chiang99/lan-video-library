<template>
  <div class="accounts">
    <div class="bar">
      <h3>账号管理</h3>
      <el-button type="primary" @click="openCreate"><el-icon><Plus /></el-icon> 新增账号</el-button>
    </div>

    <el-table v-if="!isMobile" :data="users" border stripe>
      <el-table-column prop="id" label="ID" width="70" />
      <el-table-column prop="username" label="账号" width="160" />
      <el-table-column prop="display_name" label="姓名" width="140" />
      <el-table-column label="角色" width="110">
        <template #default="{ row }">
          <el-tag :type="row.role === 'admin' ? 'danger' : 'info'">{{ row.role === 'admin' ? '管理员' : '普通用户' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'warning'">{{ row.status === 'active' ? '启用' : '禁用' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="last_login" label="最近登录" width="180" />
      <el-table-column label="操作" fixed="right">
        <template #default="{ row }">
          <el-button size="small" @click="openEdit(row)">编辑</el-button>
          <el-button size="small" @click="openReset(row)">重置密码</el-button>
          <el-button size="small" type="danger" :disabled="row.id === currentUserId" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <!-- 手机显示：账号以卡片列表呈现，避免表格横向挤压、操作列遮挡 -->
    <div v-else class="user-cards">
      <div v-for="row in users" :key="row.id" class="user-card">
        <div class="uc-top">
          <el-avatar :size="36">{{ (row.display_name || row.username || 'U').slice(0, 1) }}</el-avatar>
          <div class="uc-main">
            <div class="uc-name">{{ row.display_name || row.username }}<span class="uc-acc">@{{ row.username }}</span></div>
            <div class="uc-sub">ID {{ row.id }} · 最近登录 {{ row.last_login || '—' }}</div>
          </div>
          <div class="uc-tags">
            <el-tag size="small" :type="row.role === 'admin' ? 'danger' : 'info'">{{ row.role === 'admin' ? '管理员' : '普通用户' }}</el-tag>
            <el-tag size="small" :type="row.status === 'active' ? 'success' : 'warning'">{{ row.status === 'active' ? '启用' : '禁用' }}</el-tag>
          </div>
        </div>
        <div class="uc-actions">
          <el-button size="small" @click="openEdit(row)">编辑</el-button>
          <el-button size="small" @click="openReset(row)">重置密码</el-button>
          <el-button size="small" type="danger" plain :disabled="row.id === currentUserId" @click="remove(row)">删除</el-button>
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

const isMobile = useIsMobile();
const users = ref([]);
const dlg = ref(false);
const saving = ref(false);
const currentUserId = JSON.parse(localStorage.getItem('user') || '{}').id;
const editing = reactive({ id: null, username: '', displayName: '', role: 'user', password: '', status: 'active' });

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
  const { value } = await ElMessageBox.prompt('输入新密码（至少 6 位）', `重置密码 - ${row.username}`, { inputType: 'password' });
  await client.post(`/accounts/users/${row.id}/reset-password`, { password: value });
  ElMessage.success('密码已重置');
}

async function remove(row) {
  await ElMessageBox.confirm(`确认删除账号「${row.username}」？`, '提示', { type: 'warning' });
  await client.delete(`/accounts/users/${row.id}`);
  ElMessage.success('已删除');
  load();
}

onMounted(load);
</script>

<style scoped>
.accounts { padding: 24px 32px; }
.bar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
.bar h3 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
.w-full { width: 100%; }

/* 手机显示（宽度 ≤ 768px）：账号卡片列表 */
.user-cards { display: flex; flex-direction: column; gap: 10px; }
.user-card {
  background: #fff;
  border-radius: 16px;
  padding: 12px 14px;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px rgba(0, 0, 0, 0.05);
}
.uc-top { display: flex; align-items: center; gap: 10px; }
.uc-main { flex: 1; min-width: 0; }
.uc-name { font-size: 14px; font-weight: 600; color: #1d1d1f; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.uc-acc { font-weight: 400; font-size: 12px; color: #86868b; margin-left: 6px; }
.uc-sub { font-size: 12px; color: #86868b; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.uc-tags { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0; }
.uc-actions { display: flex; gap: 8px; margin-top: 12px; }
.uc-actions .el-button { flex: 1; margin-left: 0; }

@media (max-width: 768px) {
  .accounts { padding: 12px 12px 24px; }
  .bar { margin-bottom: 12px; }
  .bar h3 { font-size: 17px; }
}
</style>
