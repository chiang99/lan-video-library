// 原生 video/img 不会携带 Authorization 头，仅在媒体地址上附加当前令牌。
export function withToken(url) {
  if (!url) return '';
  const token = localStorage.getItem('token') || '';
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}
