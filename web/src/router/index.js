import { createRouter, createWebHashHistory } from 'vue-router';

const routes = [
  { path: '/login', name: 'login', component: () => import('../views/Login.vue'), meta: { title: '登录' } },
  {
    path: '/',
    component: () => import('../views/Layout.vue'),
    children: [
      { path: '', redirect: '/home' },
      { path: 'home', name: 'home', component: () => import('../views/Home.vue'), meta: { title: '首页' } },
      { path: 'materials', name: 'materials', component: () => import('../views/Library.vue'), meta: { library: 'raw', title: '素材库' } },
      { path: 'finals', name: 'finals', component: () => import('../views/Library.vue'), meta: { library: 'final', title: '成片库' } },
      { path: 'accounts', name: 'accounts', meta: { admin: true, title: '账号管理' }, component: () => import('../views/Accounts.vue') },
    ],
  },
];

const router = createRouter({ history: createWebHashHistory(), routes });

router.beforeEach((to) => {
  const token = localStorage.getItem('token');
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  if (!token && to.name !== 'login') return '/login';
  if (to.meta.admin && user?.role !== 'admin') return '/materials';
  if (token && to.name === 'login') return '/home';
});

router.afterEach((to) => {
  const t = to.meta?.title;
  document.title = t && to.name !== 'login' ? `${t} · 片库` : '片库 · 局域网视频素材管理';
});

export default router;