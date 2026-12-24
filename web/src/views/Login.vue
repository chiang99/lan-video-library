<template>
  <div class="login-wrap">
    <el-card class="login-card">
      <div class="brand">
        <div class="logo">素材库</div>
        <div class="sub">局域网视频素材管理与预览系统</div>
      </div>
      <el-form ref="formRef" :model="form" :rules="rules" @submit.prevent="onLogin">
        <el-form-item prop="username">
          <el-input v-model="form.username" placeholder="账号" size="large" :prefix-icon="User" />
        </el-form-item>
        <el-form-item prop="password">
          <el-input v-model="form.password" type="password" placeholder="密码" size="large" :prefix-icon="Lock" show-password @keyup.enter="onLogin" />
        </el-form-item>
        <el-button type="primary" size="large" class="login-btn" :loading="loading" @click="onLogin">登 录</el-button>
      </el-form>
      <div class="tip">初始管理员：admin / admin123（登录后请修改密码）</div>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive } from 'vue';
import { useRouter } from 'vue-router';
import { User, Lock } from '@element-plus/icons-vue';
import client from '../api/client';

const router = useRouter();
const formRef = ref();
const loading = ref(false);
const form = reactive({ username: '', password: '' });
const rules = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

async function onLogin() {
  await formRef.value.validate();
  loading.value = true;
  try {
    const res = await client.post('/auth/login', form);
    localStorage.setItem('token', res.token);
    localStorage.setItem('user', JSON.stringify(res.user));
    router.push('/materials');
  } catch (e) {
    // 拦截器已提示
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.login-wrap {
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f5f5f7;
}
.login-card { width: min(380px, 100%); padding: 28px 24px; border-radius: 24px; }
.brand { text-align: center; margin-bottom: 24px; }
.logo { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; color: #1d1d1f; }
.sub { font-size: 13px; color: #6e6e73; margin-top: 6px; }
.login-btn { width: 100%; }
.tip { margin-top: 16px; font-size: 12px; color: #9aa0a6; text-align: center; }

@media (max-width: 768px), (max-height: 480px) {
  .login-wrap { padding: 20px 16px; overflow: auto; align-items: flex-start; }
  .login-card { margin: auto 0; padding: 24px 18px; border-radius: 22px; }
  .brand { margin-bottom: 18px; }
}
</style>
