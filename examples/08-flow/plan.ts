// 院子的平面：路怎么走、每一站放在哪、稿车在哪停。只有几何，不碰画布，地面的印刷和立着的东西都照它来。
import { pathLine } from 'qi3d/paper';
import type { Pt } from 'qi3d/paper';

export type Spot = { x: number; z: number; dir: 1 | -1; back: boolean };
export type Plan = ReturnType<typeof planYard>;

/** 一排上相邻两站隔多远 */
export const GAP = 11;

/** 排 count 站：前一半在后排从左到右，后一半在前排从右到左，一排最多四站 */
export function planYard(count: number) {
  if (!(count >= 1 && count <= 8)) throw new Error('流程工坊的院子排得下 1 到 8 站（一排四站，两排）');
  // 路：从左上进来，后排从左到右，右边拐下来，前排从右到左，再从左下出去
  const lane = pathLine([
    [-52, -7.8], [-38, -6.2], [-27, -7.0], [-22.5, -6.7], [-16.5, -6.4], [-5.5, -5.9], [5.5, -6.6], [16.5, -6.0], [21.4, -4.5], [23.2, 0.6],
    [20.6, 5.7], [15.6, 7.6], [11, 7.2], [0, 8.0], [-11, 7.2], [-21, 8.2], [-36, 7.3], [-52, 8.4],
  ], { step: 0.4 });
  const pts: Pt[] = lane.pts, arc = [0];
  for (let i = 1; i < pts.length; i++) arc.push(arc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const length = arc.at(-1)!;

  /** 沿路走了 s 这么远的地方：位置和前进方向 */
  function at(s: number) {
    s = Math.min(length, Math.max(0, s));
    let i = 1;
    while (i < arc.length - 1 && arc[i] < s) i++;
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = arc[i] - arc[i - 1] || 1, k = (s - arc[i - 1]) / L;
    return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, tx: (bx - ax) / L, tz: (bz - az) / L };
  }
  /** 某一排上离 x 最近的那一点，沿路有多远 */
  function near(x: number, back: boolean) {
    let best = -1;
    pts.forEach(([px, pz], i) => { if ((pz < 1) === back && (best < 0 || Math.abs(px - x) < Math.abs(pts[best][0] - x))) best = i; });
    return arc[best];
  }

  const backCount = Math.ceil(count / 2);
  const spots: Spot[] = Array.from({ length: count }, (_, i) => {
    const back = i < backCount, n = back ? backCount : count - backCount, j = back ? i : i - backCount;
    return { x: (j - (n - 1) / 2) * GAP * (back ? 1 : -1), z: back ? -10.6 : 3.2, dir: back ? 1 : -1, back };
  });
  const depot = near(-22.5, true), stops = spots.map((p) => near(p.x, p.back));
  // 自查：停靠点得沿着路一个比一个远，不然稿车会走回头路
  if (![depot, ...stops].every((s, i, a) => !i || s > a[i - 1])) throw new Error('流程工坊：停靠点没有沿路排好');

  return {
    lane, length, at, near, spots, depot, stops,
    /** 第 i 站的停靠点沿路有多远；-1 是起点的车棚 */
    stopAt: (i: number) => (i < 0 ? depot : stops[Math.min(i, count - 1)]),
  };
}
