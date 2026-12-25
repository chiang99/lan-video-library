const db = require('../db');

const CACHE_KEY = 'daily_greeting_cache';
const FALLBACK_QUOTES = [
  '愿你眼里有光，心中有梦，脚下有路。',
  '把平凡的日子，过成自己喜欢的样子。',
  '每一次认真积累，都在悄悄成就更好的你。',
  '生活不必匆忙，美好总会在认真里生长。',
  '心怀热望，步履不停，自有前程万里。',
  '愿今天的努力，成为明天从容的底气。',
  '慢慢来，谁不是翻山越岭去相爱、去生活。',
  '保持热爱，奔赴下一场山海。',
  '所遇皆温柔，所行皆坦途，所愿皆如意。',
  '在细碎的美好里，感受生活的温度。',
  '愿你历经山河，仍觉人间值得。',
  '把每一天活得热气腾腾，把每件事做得扎扎实实。',
  '心有暖阳，无惧风霜；一路向前，一路芬芳。',
  '认真生活的人，总能找到被日子藏起来的糖。',
];

function shanghaiParts(date) {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long',
  }).formatToParts(date);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return { year: get('year'), month: get('month'), day: get('day'), weekday: get('weekday') };
}

async function getDateInfo() {
  let date = new Date();
  let timeSource = 'local';
  try {
    const res = await fetch('https://www.baidu.com/', {
      method: 'HEAD', signal: AbortSignal.timeout(4000),
    });
    const header = res.headers.get('date');
    const networkDate = header ? new Date(header) : null;
    if (networkDate && !Number.isNaN(networkDate.getTime())) {
      date = networkDate;
      timeSource = 'network';
    }
  } catch {
    // 网络时间不可用时使用本机时间，不影响首页展示
  }
  const p = shanghaiParts(date);
  return {
    dateKey: `${p.year}-${p.month}-${p.day}`,
    dateText: `${p.year}年${Number(p.month)}月${Number(p.day)}日`,
    weekday: p.weekday,
    timeSource,
  };
}

function readCache() {
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(CACHE_KEY);
    return row?.value ? JSON.parse(row.value) : null;
  } catch {
    return null;
  }
}

function writeCache(value) {
  try {
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(CACHE_KEY, JSON.stringify(value));
  } catch {
    // 缓存写失败不影响本次返回
  }
}

function cleanQuote(data) {
  const text = String(data?.hitokoto || '').trim();
  if (text.length < 5 || text.length > 70) return null;
  const from = String(data?.from || '').trim();
  const fromWho = String(data?.from_who || '').trim();
  const attribution = [...new Set([fromWho, from].filter(Boolean))].join(' · ');
  return { text, attribution };
}

async function fetchQuote(previousText) {
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch('https://v1.hitokoto.cn/?c=i&encode=json', {
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const quote = cleanQuote(await res.json());
      if (quote && quote.text !== previousText) return quote;
    } catch {
      // 继续尝试或使用本地备用句子
    }
  }
  return null;
}

function fallbackQuote(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dayIndex = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  return { text: FALLBACK_QUOTES[Math.abs(dayIndex) % FALLBACK_QUOTES.length], attribution: '' };
}

async function getDailyGreeting() {
  const date = await getDateInfo();
  const cache = readCache();
  if (cache?.dateKey === date.dateKey && cache?.quote?.text) {
    return { ...date, quote: cache.quote, quoteSource: cache.source || 'network' };
  }

  const quote = await fetchQuote(cache?.quote?.text);
  const source = quote ? 'network' : 'fallback';
  const result = quote || fallbackQuote(date.dateKey);
  writeCache({ dateKey: date.dateKey, quote: result, source });
  return { ...date, quote: result, quoteSource: source };
}

module.exports = { getDailyGreeting };
