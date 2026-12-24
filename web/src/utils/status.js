// 状态清单（与后端保持一致）
export const STATUS_LIST = [
  '待审核', '审核通过-待上线', '已上线', '内审驳回-修改中', '广审驳回-修改中', '客审驳回-修改中',
  '爆量了', '违规封户素材', '放弃测试',
];

// 状态 → 语义色（用于卡片角标、列表、统计条、快捷筛选）
export function statusTone(s = '') {
  if (s === '待审核') return 'pending';
  if (s === '审核通过-待上线') return 'ready';
  if (s === '已上线') return 'online';
  if (s.includes('驳回')) return 'rejected';
  if (s === '爆量了') return 'hot';
  if (s === '违规封户素材') return 'blocked';
  if (s === '放弃测试') return 'dropped';
  return 'other';
}