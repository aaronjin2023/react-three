// 院子里摆什么：每一站门口那一行当的两三样东西，起点的车棚边、远处的街、两排之间的矮东西、镜头底边的大树。
// 这里只出一张清单（哪件东西、放哪、多大），立起来是 yard.tsx 的事。
import { draw2, rng } from 'qi3d/paper';
import type { Piece } from 'qi3d/paper';
import { GAP } from './plan.ts';
import type { Plan } from './plan.ts';
import { C, K, dimsOf } from './prints.ts';

export type Item = {
  piece: Piece; x: number; z: number; scale?: number; sway?: number; cross?: boolean;
  /** 用第几张共用的树的印刷 */
  tree?: number;
};
type Placing = { r?: number; scale?: number; sway?: number; cross?: boolean };

/** 起点的车棚 */
export const SHED = { kind: 'shed', x: -25.2, z: -10.6, yaw: 0.1, seed: 61 };

/** kinds：每一站是哪一行当（决定门口摆什么）。返回要立起来的东西，和几张共用的树 */
export function dressYard(plan: Plan, kinds: string[]) {
  const D = draw2, rnd = rng(8), seed = () => Math.floor(rnd() * 1e6);
  const items: Item[] = [];
  const taken: [x: number, z: number, r: number][] = []; // 已经占了的地方 [x, z, 半径]：摆东西的时候互相让开
  const mark = (x: number, z: number, r: number) => taken.push([x, z, r]);
  const free = (x: number, z: number, r = 0.8) => plan.lane.dist(x, z) > 2.1 + r * 0.6 && taken.every(([a, b, q]) => Math.hypot(a - x, b - z) > q + r);
  const reserve = (kind: string, x: number, z: number) => { const d = dimsOf(kind); mark(x, z - d.d / 2, d.w * 0.62); }; // 一座屋占的地方
  const put = (piece: Piece, x: number, z: number, { r = 0.8, ...o }: Placing = {}) => { mark(x, z, r); items.push({ piece, x, z, ...o }); };

  // 每一站门口：这一行当的两三样东西
  const PROPS: Record<string, (x: number, z: number) => void> = {
    mail: (x, z) => { put(K.mailbox(), x + 2.2, z + 1.0); put(K.sack(), x - 2.3, z + 0.9, { scale: 0.95 }); put(K.sack(), x - 3.1, z + 1.3, { scale: 0.8 }); put(K.person({ coat: C.slate, trim: C.red, hat: C.slateDark, extra: (g, ink) => { g.fillStyle = ink(C.kraft); D.rect(g, 0.36, 0.86, 0.6, 0.7, 0.1); g.fillStyle = ink(C.cream, 'print'); D.rect(g, 0.46, 1.3, 0.4, 0.12); } }), x - 1.5, z + 1.5); },
    proof: (x, z) => { put(K.line(), x - 3.3, z + 0.9, { scale: 0.85, sway: 0.25 }); put(K.board(), x + 2.6, z + 0.8, { scale: 0.8 }); put(K.person({ coat: C.news, trim: C.slate, extra: (g, ink) => { g.fillStyle = ink(C.cream); D.rect(g, -1.06, 1.2, 0.56, 0.74, 0.03); g.fillStyle = ink(C.red, 'print'); D.rect(g, -0.98, 1.66, 0.34, 0.06); g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.98, 1.5, 0.4, 0.04); D.rect(g, -0.98, 1.38, 0.3, 0.04); } }), x + 1.5, z + 1.6); },
    type: (x, z) => { put(K.typecase(), x - 2.5, z + 0.8, { scale: 0.9 }); put(K.typecase(), x + 2.5, z + 0.7, { scale: 0.74 }); put(K.crate(), x + 3.6, z + 1.5, { scale: 0.8 }); put(K.person({ coat: C.kraftDark, trim: C.cream, hat: C.slate }), x - 1.3, z + 1.6); },
    desk: (x, z) => { put(K.desk(), x - 2.5, z + 1.1, { scale: 0.92 }); put(K.tub(seed()), x + 2.4, z + 0.8); put(K.person({ coat: C.tealDark, trim: C.ochre, hair: C.grey, extra: (g, ink) => { g.fillStyle = ink(C.red); D.rect(g, 0.62, 1.5, 0.12, 0.7, 0.05); } }), x - 0.9, z + 1.7); },
    press: (x, z) => { put(K.rolls(), x - 3.1, z + 1.0); put(K.barrel(), x + 3.0, z + 0.8); put(K.barrel(), x + 3.9, z + 1.3, { scale: 0.85 }); put(K.person({ coat: C.slateLight, trim: C.ink, hat: C.brick }), x + 1.9, z + 1.7); },
    bind: (x, z) => { put(K.bundle(5), x - 2.4, z + 0.9); put(K.bundle(3), x - 3.3, z + 1.4, { scale: 0.9 }); put(K.crate(), x + 2.5, z + 0.8); put(K.bundle(2), x + 2.6, z + 1.7, { scale: 0.85 }); },
    stand: (x, z) => { put(K.rack(), x - 2.6, z + 0.9); put(K.bike(), x + 2.9, z + 1.1, { scale: 0.92 }); put(K.person({ coat: C.brick, trim: C.cream, hat: C.kraftDark, extra: (g, ink) => { g.fillStyle = ink(C.news); D.rect(g, 0.5, 1.5, 0.64, 0.8, 0.03); g.fillStyle = ink(C.red, 'print'); D.rect(g, 0.56, 2.1, 0.5, 0.09); g.fillStyle = ink(C.ink, 'print'); D.rect(g, 0.56, 1.9, 0.5, 0.04); D.rect(g, 0.56, 1.76, 0.36, 0.04); } }), x - 1.2, z + 1.5); },
  };
  plan.spots.forEach((p, i) => { reserve(kinds[i], p.x, p.z); (PROPS[kinds[i]] ?? PROPS.bind)(p.x, p.z); });

  // 布景：起点的车棚边、远处的街、两排之间的矮东西、镜头底边的大树
  reserve(SHED.kind, SHED.x, SHED.z);
  put(K.crate(), -21.4, -9.6, { scale: 0.9 }); put(K.bundle(3), -28.6, -9.2, { scale: 0.9 });
  const trees = [K.tree(11, 8), K.tree(23, 7.4), K.tree(37, 8.4)];
  const treeAt = (i: number, x: number, z: number, scale = 1) => { mark(x, z, 1.2); items.push({ piece: trees[i % 3], tree: i % 3, x, z, cross: true, sway: 0.6, scale }); };
  // 后排屋与屋之间：树退到屋后面，树冠从屋顶上露出来；门口线上摆一丛花
  plan.spots.filter((p) => p.back).forEach((p, i, a) => {
    const x = p.x + GAP / 2;
    treeAt(i, x, -15.2, 0.95 + (i % 2) * 0.08);
    if (i < a.length - 1) { put(K.shrub(seed(), i % 2 ? C.cream : C.ochre), x + 0.2, -10.2, { scale: 0.8 }); }
  });
  treeAt(2, -29.5, -14, 1.0); put(K.poplar(seed()), 26.5, -9.6, { cross: true, sway: 0.5 }); put(K.shrub(seed(), C.cream), 23.6, -9.4); put(K.poplar(seed()), -30.5, -9, { cross: true, sway: 0.5, scale: 0.9 });
  // 远处：一排街屋的剪影、杨树和灌木
  [[-33, -24, 31], [-17, -22.5, 32], [-1, -24.5, 33], [15, -22.5, 34], [31, -24, 35]].forEach(([x, z, s]) => put(K.street(s), x, z, { scale: 1.12, r: 6 }));
  [[-25, -19.6], [-9, -19], [7, -19.8], [23, -19], [36, -17]].forEach(([x, z], i) => (i % 2 ? treeAt(i, x, z, 1.1) : put(K.poplar(seed()), x, z, { cross: true, sway: 0.5, scale: 1.1 })));
  [[-16, -18.6], [0.5, -18.2], [15.5, -18.4], [30, -19.5], [-34, -18]].forEach(([x, z], i) => put(K.shrub(seed(), i % 2 ? C.cream : C.ochre), x, z, { scale: 1.2 }));
  // 两排之间：只放矮的，而且只放在前排屋与屋的空当里，不然会被屋顶挡住
  const front = plan.spots.filter((p) => !p.back).map((p) => p.x).sort((a, b) => a - b);
  front.slice(0, -1).forEach((x0, i) => {
    const x = (x0 + front[i + 1]) / 2;
    put(K.hedge(seed(), 4), x, -2.5, { scale: 0.9 }); put(K.lamp(), x - 0.2, -0.6, { scale: 0.84 });
    put(i % 2 ? K.bench() : K.tub(seed()), x + 0.1, 1.0, { scale: 0.85 }); put(i % 2 ? K.crate() : K.bundle(3), x + 0.5, 2.9, { scale: 0.78 });
  });
  const xl = front[0] - 6.2, xr = front.at(-1)! + 6.6;
  put(K.hedge(seed(), 5), xl - 1.6, -2.3); put(K.bench(), xl - 0.6, 0.2, { scale: 0.9 }); put(K.tub(seed()), xl + 1.6, 1.4, { scale: 0.85 }); put(K.cat(), xl - 2.4, 1.6, { scale: 0.9 }); put(K.lamp(), xl + 1.9, -0.8, { scale: 0.84 });
  put(K.mailbox(), xl - 1.2, 3.6); put(K.shrub(seed(), C.ochre), xl - 4.6, 2.4); put(K.hedge(seed(), 4), xl - 6.8, -0.6, { scale: 0.9 });
  put(K.hedge(seed(), 4), xr - 0.6, -1.9, { scale: 0.9 }); put(K.tub(seed()), xr + 1.4, 1.6, { scale: 0.9 }); put(K.lamp(), xr + 0.6, -0.2, { scale: 0.84 }); put(K.bundle(4), xr - 0.2, 2.9, { scale: 0.8 });
  for (const [x, z, f] of [[xl + 0.4, 2.9, 1], [xl + 1.1, 3.4, -1], [xr + 1.0, -3.3, 1], [-18.5, 10.6, 1], [6.4, 10.9, -1], [7.2, 10.5, 1]]) if (free(x, z, 0.3)) put(K.pigeon(f), x, z, { r: 0.3 });
  // 镜头底边：大的、会被虚掉的
  treeAt(0, -21, 15.6, 1.5); treeAt(2, 18.5, 16.2, 1.6); treeAt(1, 31, 12.5, 1.4); treeAt(2, -34, 12, 1.35);
  put(K.shrub(seed(), C.cream), -9.5, 13.6, { scale: 1.5 }); put(K.shrub(seed(), C.ochre), 8.5, 14.2, { scale: 1.4 }); put(K.bundle(4), -2.5, 12.6, { scale: 1.2 }); put(K.hedge(seed(), 6), 27, 15.5, { scale: 1.3 }); put(K.hedge(seed(), 6), -29, 16.5, { scale: 1.3 });
  return { items, trees };
}
