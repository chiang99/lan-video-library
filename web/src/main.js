import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import './styles/apple.css';
import * as Icons from '@element-plus/icons-vue';
import App from './App.vue';
import router from './router';

// 深色模式：跟随系统
const mq = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  document.documentElement.classList.toggle('dark', mq.matches);
}
applyTheme();
if (mq.addEventListener) mq.addEventListener('change', applyTheme);

const app = createApp(App);
for (const [name, comp] of Object.entries(Icons)) app.component(name, comp);
app.use(ElementPlus, { locale: zhCn });
app.use(router);
app.mount('#app');