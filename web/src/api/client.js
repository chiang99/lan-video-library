import axios from 'axios';
import { ElMessage } from 'element-plus';

const client = axios.create({
  baseURL: '/api',
  timeout: 30000,
});

// 统一错误提示：同一错误 1.5 秒内不重复弹出
let lastToast = { msg: '', at: 0 };
function toastError(msg) {
  const now = Date.now();
  if (msg === lastToast.msg && now - lastToast.at < 1500) return;
  lastToast = { msg, at: now };
  ElMessage.error(msg);
}

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res.data,
  (err) => {
    const status = err.response?.status;
    const msg = err.response?.data?.message || err.message || '请求失败';
    if (status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!location.hash.includes('/login')) location.hash = '#/login';
      if (!err.config?.silent) toastError(msg || '登录已失效，请重新登录');
    } else if (!err.config?.silent) {
      toastError(msg);
    }
    return Promise.reject(new Error(msg));
  }
);

export default client;