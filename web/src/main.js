import { createApp } from 'vue';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import './styles/apple.css';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Calendar, CircleCheckFilled,
  Close, CopyDocument, DArrowLeft, DArrowRight, Delete, Download,
  Film, FolderOpened, Grid, InfoFilled, Iphone, Link, List, MagicStick,
  Monitor, Plus, Refresh, Right, Search, Select, Star, StarFilled,
  Upload, UploadFilled, User, VideoCamera,
} from '@element-plus/icons-vue';
import App from './App.vue';
import router from './router';

const mq = window.matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  document.documentElement.classList.toggle('dark', mq.matches);
}
applyTheme();
if (mq.addEventListener) mq.addEventListener('change', applyTheme);

const app = createApp(App);
const icons = {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Calendar, CircleCheckFilled,
  Close, CopyDocument, DArrowLeft, DArrowRight, Delete, Download,
  Film, FolderOpened, Grid, InfoFilled, Iphone, Link, List, MagicStick,
  Monitor, Plus, Refresh, Right, Search, Select, Star, StarFilled,
  Upload, UploadFilled, User, VideoCamera,
};
// 仅注册实际使用的图标，避免把整套图标打包进首屏。
for (const [name, comp] of Object.entries(icons)) app.component(name, comp);
app.use(router);
app.mount('#app');
