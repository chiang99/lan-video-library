export function fmtDuration(sec) {
  const n = Number(sec);
  if (!n || Number.isNaN(n)) return '';
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

// 相对时间：刚刚 / x 分钟前 / x 小时前 / 昨天 / x 天前 / 日期
export function fmtRelative(str) {
  if (!str) return '—';
  const t = new Date(String(str).replace(' ', 'T')).getTime();
  if (Number.isNaN(t)) return String(str);
  const diff = Date.now() - t;
  if (diff < 0) return String(str).slice(0, 16);
  const m = Math.floor(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return `${m} 分钟前`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.floor(h / 24);
  if (d === 1) return '昨天';
  if (d < 7) return `${d} 天前`;
  return String(str).slice(0, 10);
}