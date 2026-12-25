<template>
  <div class="home-page">
    <section class="hero">
      <div class="hero-glow glow-blue" />
      <div class="hero-glow glow-teal" />
      <div class="hero-inner">
        <div class="hero-topline">
          <div class="eyebrow"><span class="live-dot" /> 局域网视频素材管理</div>
          <time class="hero-date"><el-icon><Calendar /></el-icon>{{ daily.dateText || '正在获取日期…' }}<span v-if="daily.weekday"> · {{ daily.weekday }}</span></time>
        </div>
        <h1>你好，{{ displayName }}。</h1>
        <div class="daily-words" aria-live="polite">
          <p class="daily-quote">“{{ daily.quote.text }}”</p>
          <div v-if="daily.quote.attribution" class="quote-from">—— {{ daily.quote.attribution }}</div>
        </div>
        <div class="hero-meta">
          <span><el-icon><CircleCheckFilled /></el-icon> 服务运行中</span>
          <span><el-icon><Monitor /></el-icon> {{ hostname }}</span>
        </div>
      </div>
    </section>

    <div class="home-content">
      <section class="library-grid" aria-label="素材库入口">
        <router-link to="/finals" class="library-card final-card">
          <div class="card-top">
            <span class="lib-icon final-icon"><el-icon><Film /></el-icon></span>
            <span class="enter-icon"><el-icon><ArrowRight /></el-icon></span>
          </div>
          <div class="lib-name">成片库</div>
          <div class="lib-desc">审核、整理与查看最终成片</div>
          <div class="lib-bottom">
            <span class="lib-count">{{ finalCount }}<small> 个成片</small></span>
            <span class="lib-link">进入成片库 <el-icon><Right /></el-icon></span>
          </div>
        </router-link>

        <router-link to="/materials" class="library-card raw-card">
          <div class="card-top">
            <span class="lib-icon raw-icon"><el-icon><FolderOpened /></el-icon></span>
            <span class="enter-icon"><el-icon><ArrowRight /></el-icon></span>
          </div>
          <div class="lib-name">素材库</div>
          <div class="lib-desc">检索、预览与管理原始视频素材</div>
          <div class="lib-bottom">
            <span class="lib-count">{{ rawCount }}<small> 个素材</small></span>
            <span class="lib-link">进入素材库 <el-icon><Right /></el-icon></span>
          </div>
        </router-link>
      </section>

      <section class="info-grid">
        <div class="info-card access-card">
          <div class="section-heading">
            <span class="section-icon access-icon"><el-icon><Link /></el-icon></span>
            <div>
              <h2>访问{{ siteState.name }}</h2>
              <p>同一局域网下，电脑和手机都可以使用</p>
            </div>
          </div>

          <div class="address-list">
            <div class="address-row">
              <div class="address-info">
                <span class="address-label"><el-icon><Monitor /></el-icon> 本机访问</span>
                <span class="address-value">{{ access.localUrl || currentOrigin }}</span>
              </div>
              <button type="button" class="copy-btn" title="复制本机地址" @click="copyAddress(access.localUrl || currentOrigin)">
                <el-icon><CopyDocument /></el-icon><span>复制</span>
              </button>
            </div>
            <div v-for="url in lanUrls" :key="url" class="address-row">
              <div class="address-info">
                <span class="address-label"><el-icon><Iphone /></el-icon> 手机 / 局域网访问</span>
                <span class="address-value">{{ url }}</span>
              </div>
              <button type="button" class="copy-btn" title="复制局域网地址" @click="copyAddress(url)">
                <el-icon><CopyDocument /></el-icon><span>复制</span>
              </button>
            </div>
          </div>
          <div class="network-tip">
            <el-icon><InfoFilled /></el-icon>
            <span>手机连接与这台电脑相同的 Wi-Fi，在浏览器中打开局域网地址。</span>
          </div>
        </div>

        <div class="info-card guide-card">
          <div class="section-heading">
            <span class="section-icon guide-icon"><el-icon><MagicStick /></el-icon></span>
            <div>
              <h2>快速开始</h2>
              <p>让素材管理更简单、更高效</p>
            </div>
          </div>
          <div class="guide-list">
            <div class="guide-item">
              <span class="guide-num">1</span>
              <div><strong>快速找到需要的视频</strong><p>使用搜索和状态、类目、品牌、标签筛选。</p></div>
            </div>
            <div class="guide-item">
              <span class="guide-num">2</span>
              <div><strong>打开详情，集中处理</strong><p>预览视频，修改资料，查看评论与操作记录。</p></div>
            </div>
            <div class="guide-item">
              <span class="guide-num">3</span>
              <div><strong>手机也能随时查看</strong><p>适配手机显示，支持全屏和上一个 / 下一个切换。</p></div>
            </div>
          </div>
        </div>
      </section>

      <footer class="home-footer">
        <span>{{ siteState.name }} · 局域网视频素材管理</span>
        <span>API {{ access.apiPrefix || '/api' }} · 端口 {{ access.port || 8080 }}</span>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import client from '../api/client';
import { setSiteName, siteState } from '../utils/site';

const user = JSON.parse(localStorage.getItem('user') || '{}');
const displayName = computed(() => user.displayName || user.username || '欢迎回来');
const finalCount = ref(0);
const rawCount = ref(0);
const hostname = ref('');
const access = ref({ localUrl: '', lanUrls: [], apiPrefix: '/api', port: 8080 });
const currentOrigin = window.location.origin;
const lanUrls = computed(() => (access.value.lanUrls?.length ? access.value.lanUrls : [currentOrigin]));
const daily = ref({
  dateText: '', weekday: '',
  quote: { text: '把平凡的日子，过成自己喜欢的样子。', attribution: '' },
});

async function loadHome() {
  const results = await Promise.allSettled([
    client.get('/materials/stats', { params: { library: 'final' }, silent: true }),
    client.get('/materials/stats', { params: { library: 'raw' }, silent: true }),
    client.get('/settings/access-info', { silent: true }),
    client.get('/settings/daily-greeting', { silent: true }),
  ]);
  if (results[0].status === 'fulfilled') finalCount.value = results[0].value.total || 0;
  if (results[1].status === 'fulfilled') rawCount.value = results[1].value.total || 0;
  if (results[2].status === 'fulfilled') {
    access.value = results[2].value;
    hostname.value = results[2].value.hostname || '';
    setSiteName(results[2].value.siteName);
  }
  if (results[3].status === 'fulfilled' && results[3].value.quote?.text) {
    daily.value = results[3].value;
  }
}

async function copyAddress(text) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const input = document.createElement('textarea');
    input.value = text;
    input.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
  }
  ElMessage.success('访问地址已复制');
}

onMounted(loadHome);
</script>

<style scoped>
.home-page {
  min-height: 100%;
  padding: 30px 32px 18px;
  overflow: hidden;
}
.hero {
  position: relative;
  max-width: 1120px;
  margin: 0 auto 26px;
  padding: 38px 42px;
  border: 1px solid var(--app-card-border);
  border-radius: 28px;
  background: var(--app-card);
  box-shadow: var(--app-shadow-sm);
  overflow: hidden;
  isolation: isolate;
}
.hero::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -2;
  background: linear-gradient(120deg, rgba(10, 132, 255, 0.035), transparent 56%, rgba(0, 199, 190, 0.04));
}
.hero-glow { position: absolute; z-index: -1; border-radius: 50%; filter: blur(1px); pointer-events: none; }
.glow-blue { width: 260px; height: 260px; right: -40px; top: -130px; background: radial-gradient(circle, rgba(10,132,255,.13), transparent 68%); }
.glow-teal { width: 220px; height: 220px; right: 140px; bottom: -165px; background: radial-gradient(circle, rgba(0,199,190,.11), transparent 68%); }
.eyebrow { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 600; letter-spacing: .03em; color: #0071e3; }
.live-dot { width: 7px; height: 7px; border-radius: 50%; background: #30d158; box-shadow: 0 0 0 4px rgba(48,209,88,.12); }
.hero-topline { display: flex; align-items: center; justify-content: space-between; gap: 18px; }
.hero-date { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; font-size: 12.5px; font-weight: 500; color: var(--app-text-2); font-variant-numeric: tabular-nums; }
.hero-date .el-icon { color: #0071e3; font-size: 15px; }
h1 { margin: 12px 0 10px; font-size: clamp(30px, 3.1vw, 42px); line-height: 1.15; letter-spacing: -.035em; font-weight: 700; color: var(--app-text); }
.daily-words { max-width: 800px; min-height: 45px; }
.daily-quote { margin: 0; font-size: 15.5px; line-height: 1.65; color: var(--app-text-2); letter-spacing: -.01em; }
.quote-from { margin-top: 3px; font-size: 11.5px; line-height: 1.5; color: var(--app-text-3); }
.hero-meta { display: flex; align-items: center; gap: 18px; margin-top: 15px; font-size: 12px; color: var(--app-text-3); }
.hero-meta span { display: inline-flex; align-items: center; gap: 5px; }
.hero-meta span:first-child { color: #248a3d; }
.home-content { max-width: 1120px; margin: 0 auto; }
.library-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
.library-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 218px;
  padding: 25px 27px 22px;
  border: 1px solid var(--app-card-border);
  border-radius: 24px;
  background: var(--app-card);
  color: var(--app-text);
  text-decoration: none;
  box-shadow: var(--app-shadow-sm);
  overflow: hidden;
  transition: transform .22s ease, box-shadow .22s ease, border-color .22s ease;
}
.library-card::after { content: ''; position: absolute; width: 180px; height: 180px; top: -100px; right: -65px; border-radius: 50%; pointer-events: none; }
.final-card::after { background: radial-gradient(circle, rgba(10,132,255,.1), transparent 68%); }
.raw-card::after { background: radial-gradient(circle, rgba(191,90,242,.09), transparent 68%); }
.card-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; }
.lib-icon { display: inline-flex; align-items: center; justify-content: center; width: 48px; height: 48px; border-radius: 15px; font-size: 24px; }
.final-icon { color: #0a84ff; background: rgba(10,132,255,.11); }
.raw-icon { color: #a55eea; background: rgba(191,90,242,.11); }
.enter-icon { display: inline-flex; color: var(--app-text-3); font-size: 18px; transition: transform .2s, color .2s; }
.lib-name { font-size: 23px; line-height: 1.3; font-weight: 650; letter-spacing: -.02em; }
.lib-desc { margin-top: 5px; color: var(--app-text-2); font-size: 13.5px; }
.lib-bottom { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-top: auto; padding-top: 21px; }
.lib-count { font-size: 26px; line-height: 1; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.lib-count small { font-size: 12px; font-weight: 400; color: var(--app-text-3); }
.lib-link { display: inline-flex; align-items: center; gap: 3px; font-size: 12.5px; font-weight: 500; color: #0071e3; }
.info-grid { display: grid; grid-template-columns: 1.12fr .88fr; gap: 18px; margin-top: 18px; }
.info-card { padding: 24px 26px; border: 1px solid var(--app-card-border); border-radius: 24px; background: var(--app-card); box-shadow: var(--app-shadow-sm); }
.section-heading { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
.section-icon { display: inline-flex; align-items: center; justify-content: center; width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0; font-size: 19px; }
.access-icon { color: #00a8a0; background: rgba(0,199,190,.11); }
.guide-icon { color: #ff9f0a; background: rgba(255,159,10,.12); }
.section-heading h2 { margin: 0 0 3px; font-size: 17px; line-height: 1.3; font-weight: 650; letter-spacing: -.01em; }
.section-heading p { margin: 0; font-size: 12px; color: var(--app-text-3); }
.address-list { display: flex; flex-direction: column; gap: 8px; }
.address-row { display: flex; align-items: center; gap: 10px; min-height: 62px; padding: 11px 12px 11px 14px; border-radius: 14px; background: var(--app-fill); }
.address-info { display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1; }
.address-label { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--app-text-3); }
.address-value { font-size: 14px; font-weight: 550; color: var(--app-text); font-variant-numeric: tabular-nums; word-break: break-all; }
.copy-btn { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 10px; border: 0; border-radius: 9px; background: var(--app-card); color: #0071e3; font-size: 12px; cursor: pointer; box-shadow: 0 1px 3px rgba(0,0,0,.08); flex-shrink: 0; }
.copy-btn:active { transform: scale(.96); }
.network-tip { display: flex; align-items: flex-start; gap: 7px; margin-top: 13px; font-size: 11.5px; line-height: 1.55; color: var(--app-text-3); }
.network-tip .el-icon { margin-top: 2px; flex-shrink: 0; }
.guide-list { display: flex; flex-direction: column; gap: 17px; }
.guide-item { display: flex; align-items: flex-start; gap: 11px; }
.guide-num { display: inline-flex; align-items: center; justify-content: center; width: 25px; height: 25px; border-radius: 50%; flex-shrink: 0; background: var(--app-fill); color: var(--app-text-2); font-size: 12px; font-weight: 600; }
.guide-item strong { display: block; margin: 2px 0 3px; font-size: 13px; font-weight: 600; color: var(--app-text); }
.guide-item p { margin: 0; font-size: 11.5px; line-height: 1.55; color: var(--app-text-3); }
.home-footer { display: flex; justify-content: space-between; gap: 12px; padding: 22px 4px 0; font-size: 10.5px; color: var(--app-text-3); }
@media (hover: hover) {
  .library-card:hover { transform: translateY(-4px); box-shadow: var(--app-shadow); border-color: rgba(10,132,255,.16); }
  .library-card:hover .enter-icon { transform: translateX(3px); color: #0071e3; }
  .copy-btn:hover { background: #e5effc; }
}
@media (max-width: 768px) {
  .home-page { padding: 16px 14px 20px; }
  .hero { padding: 26px 22px; margin-bottom: 14px; border-radius: 22px; }
  .hero-topline { flex-direction: column; align-items: flex-start; gap: 9px; }
  .hero-date { font-size: 11.5px; }
  h1 { margin-top: 13px; font-size: 30px; }
  .daily-quote { font-size: 14px; line-height: 1.65; }
  .quote-from { font-size: 11px; }
  .hero-meta { margin-top: 15px; gap: 12px; font-size: 11px; flex-wrap: wrap; }
  .library-grid { gap: 10px; }
  .library-card { min-height: 184px; padding: 18px 16px 16px; border-radius: 20px; }
  .card-top { margin-bottom: 16px; }
  .lib-icon { width: 40px; height: 40px; border-radius: 12px; font-size: 21px; }
  .enter-icon { display: none; }
  .lib-name { font-size: 19px; }
  .lib-desc { font-size: 11px; line-height: 1.5; min-height: 33px; }
  .lib-bottom { display: block; padding-top: 13px; }
  .lib-count { display: block; font-size: 22px; }
  .lib-link { margin-top: 10px; font-size: 11.5px; }
  .info-grid { grid-template-columns: 1fr; gap: 12px; margin-top: 12px; }
  .info-card { padding: 20px 17px; border-radius: 20px; }
  .section-heading { margin-bottom: 16px; }
  .address-row { padding: 10px 10px 10px 12px; }
  .address-value { font-size: 12.5px; }
  .copy-btn { padding: 0 9px; }
  .copy-btn span { display: none; }
  .guide-list { gap: 15px; }
  .home-footer { flex-direction: column; gap: 4px; padding: 17px 4px 0; }
}
@media (prefers-color-scheme: dark) {
  .hero-meta span:first-child { color: #30d158; }
  .raw-icon { color: #bf5af2; }
  .copy-btn:hover { background: var(--app-fill-2); }
}
</style>
