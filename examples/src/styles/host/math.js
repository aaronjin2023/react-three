// 插值、缓动和定种子的随机数。照 Game-Anything 风格包的 _shared/draw.mjs（MIT，见上一级的 README）。

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (t, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, t));
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;

/** 给定种子的随机数：同一个场景每次画出来都一样 */
export function rng(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
