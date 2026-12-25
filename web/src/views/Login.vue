<template>
  <div class="login-wrap">
    <el-card class="login-card">
      <div class="brand">
        <span class="logo-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="48" height="48">
            <defs>
              <linearGradient id="lvLoginGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#0a84ff" />
                <stop offset="1" stop-color="#00c7be" />
              </linearGradient>
            </defs>
            <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#lvLoginGrad)" />
            <path d="M13 9.6 L23 16 L13 22.4 Z" fill="#fff" />
          </svg>
        </span>
        <div class="logo">{{ siteState.name }}</div>
        <div class="sub">局域网视频素材管理与预览</div>
      </div>
      <el-form ref="formRef" :model="form" :rules="rules" @submit.prevent="onLogin">
        <el-form-item prop="username">
          <el-input ref="userInput" v-model="form.username" placeholder="账号" size="large" :prefix-icon="User" autocomplete="username" />
        </el-form-item>
        <el-form-item prop="password">
          <el-input v-model="form.password" type="password" placeholder="密码" size="large" :prefix-icon="Lock" show-password autocomplete="current-password" @keyup.enter="onLogin" />
        </el-form-item>
        <el-button type="primary" size="large" class="login-btn" :loading="loading" native-type="submit" @click.prevent="onLogin">登 录</el-button>
      </el-form>
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, nextTick } from 'vue';
import { useRouter } from 'vue-router';
import { User, Lock } from '@element-plus/icons-vue';
import client from '../api/client';
import { siteState } from '../utils/site';

const router = useRouter();
const formRef = ref();
const userInput = ref();
const loading = ref(false);
const form = reactive({ username: '', password: '' });
const rules = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

onMounted(async () => {
  await nextTick();
  userInput.value?.focus?.();
});

async function onLogin() {
  if (loading.value) return;
  try { await formRef.value.validate(); } catch { return; }
  loading.value = true;
  try {
    const res = await client.post('/auth/login', form);
    localStorage.setItem('token', res.token);
    localStorage.setItem('user', JSON.stringify(res.user));
    router.push('/home');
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
  background: var(--app-bg);
  padding: 20px;
}
.login-card { width: min(380px, 100%); padding: 30px 26px 26px; border-radius: 26px; }
.brand { text-align: center; margin-bottom: 24px; }
.logo-mark { display: inline-flex; width: 48px; height: 48px; border-radius: 13px; box-shadow: 0 8px 20px rgba(0, 113, 227, 0.32); margin-bottom: 10px; }
.logo { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; color: var(--app-text); }
.sub { font-size: 13px; color: var(--app-text-2); margin-top: 6px; }
.login-btn { width: 100%; }

@media (max-width: 768px), (max-height: 480px) {
  .login-wrap { align-items: flex-start; }
  .login-card { margin: auto 0; padding: 24px 18px; border-radius: 22px; }
  .brand { margin-bottom: 18px; }
}
</style>