// 摆法：纸片多大，第几次发牌每张落在哪。纯计算，不碰页面。
export type Spot = { x: number; y: number; rotation: number };

export const CARD_W = 184, CARD_H = 248, RING_R = 46;
export const WIDTH = 1200, HEIGHT = 760; // 桌面的尺寸（viewBox）；实际显示多大由页面的样式定

// 同样的 (第几次发牌, 第几个数) 总是同一个 0..1：摆法能重现，重渲染不会乱跳
function rand(deal: number, n: number) {
  let t = (Math.imul(deal, 0x9e3779b1) + Math.imul(n + 1, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** 第 deal 次发牌每张落在哪：横着排开一道弧，谁占哪一格、偏多少都跟着 deal 变；deal 是 0 就全叠在中间 */
export function scatter(count: number, deal: number, width = WIDTH, height = HEIGHT): Spot[] {
  const pile: Spot = { x: width / 2, y: height / 2 + 30, rotation: 0 };
  if (!deal) return Array.from({ length: count }, () => pile);
  const gap = Math.min(148, (width - CARD_W) / Math.max(1, count - 1));
  const slotOf = Array.from({ length: count }, (_, i) => i).sort((a, b) => rand(deal, a) - rand(deal, b));
  const spots: Spot[] = [];
  slotOf.forEach((card, slot) => {
    const k = slot - (count - 1) / 2, jitter = (n: number) => rand(deal, 10 * n + slot) - 0.5;
    spots[card] = { x: width / 2 + k * gap + jitter(1) * 44, y: pile.y + Math.abs(k) * 12 + jitter(2) * 96, rotation: k * 4.5 + jitter(3) * 16 };
  });
  return spots;
}
