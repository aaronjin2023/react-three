// 报馆院子里所有东西的印刷：颜色、墙和瓦的画法、每种片的轮廓和画法、地面。
// 这里只有"画"：每个函数返回 [轮廓, 怎么印]，立起来、摆在哪是 yard.tsx 的事。
import { draw2, drawnPiece, fillLeaf, fillLimb, rgba, rng, shade, shape } from 'qi3d/paper';
import type { GroundTools, Ink, Paint, Piece, Print } from 'qi3d/paper';
import type { Plan } from './plan.ts';

type G = CanvasRenderingContext2D;
type Draw = (g: G, ink: Ink) => void;

// ---------- 色 ----------
export const C = {
  ground: '#dcdad5', groundDark: '#c4c1b8', lane: '#eeebe3', laneEdge: '#aaa59a',
  brick: '#b9523a', brickDark: '#8c3b2b', brickLight: '#d0694a',
  slate: '#3f4b5c', slateLight: '#5b6a7e', slateDark: '#333d4b',
  news: '#efe6d2', plaster: '#e9dcc0', kraft: '#c39a62', kraftDark: '#9a7444', kraftLight: '#d6b17c',
  sage: '#7f946a', sageDark: '#56704f', sageLight: '#a3b182', teal: '#3f7f7a', tealDark: '#2c5f5b', ochre: '#d2a544',
  red: '#c8402f', cream: '#f6efdc', lamp: '#f6c453', ink: '#2b2420', bark: '#6a4a36', skin: '#f0d6b4', grey: '#8d8f98',
};
/** 纸色：比默认冷一点的米白，衬新闻纸 */
export const STOCK = '#f2eee4';

const PI = Math.PI, D = draw2;
const piece = (draw: Draw, w: number, h: number, name: string): Piece => drawnPiece(draw, { w, h, name });

// ---------- 印刷的小工具 ----------
export const two = (c: string, k = 0.1): Paint => (P) => { P.gradient(shade(c, k), shade(c, -k), 0.5); P.felt(0.7); };
const shadeIn = (P: Print, c: string, a = 0.28) => P.innerShade(shade(c, -0.55), { alpha: a, blurPx: 8 });
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
// 印字：画布是 y 朝上的，字要翻回来
export const label = (g: G, txt: string, x: number, y: number, size: number, col: string, weight = 900) => { g.save(); g.translate(x, y); g.scale(size / 40, -size / 40); g.font = `${weight} 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(txt, 0, 2); g.restore(); };
const arch = (g: G, cx: number, y0: number, w: number, h: number) => { g.beginPath(); g.moveTo(cx - w / 2, y0); g.lineTo(cx - w / 2, y0 + h - w / 2); g.arc(cx, y0 + h - w / 2, w / 2, PI, 0, true); g.lineTo(cx + w / 2, y0); g.closePath(); g.fill(); };
const glowAt = ([pts, paint]: Piece, fn: (g: G) => void): Piece => [pts, (P) => { paint(P); P.glow((g) => { g.fillStyle = '#fff'; fn(g); }); }];

// 墙的三种料：砖只在墙角墙脚露出几块，木板一条一条，灰泥上几点斑
type Wall = 'brick' | 'board' | 'plaster';
type Emblem = 'letter' | 'clock' | 'cog';
export type Dims = { w: number; d: number; wallH: number; roofH: number };
type Look = { wall: string; mat: Wall; base: string; door: string; roof: string[]; emblem?: Emblem; dims?: Partial<Dims>; wide?: boolean; plain?: boolean; awning?: boolean };

export const WALL: Record<Wall, (P: Print, col: string) => void> = {
  brick: (P, col) => P.layer((g) => {
    const { box, r } = P, bh = box.h / 11, bw = bh * 2.3;
    for (let j = 0; j * bh < box.h; j++) for (let i = -1; i * bw < box.w; i++) {
      const x = box.x0 + (i + (j % 2) * 0.5) * bw, y = box.y0 + j * bh, edge = Math.min(x - box.x0, box.x1 - x - bw) / box.w;
      if (r() > (edge < 0.08 ? 0.9 : j < 3 ? 0.55 : 0.2)) continue;
      g.fillStyle = shade(col, -0.1 + (r() - 0.5) * 0.24); g.beginPath(); g.roundRect(x + bw * 0.05, y + bh * 0.08, bw * 0.9, bh * 0.84, bh * 0.14); g.fill();
    }
  }, shade(col, -0.1), { lip: 0.5, depth: 0.5 }),
  board: (P, col) => P.layer((g) => {
    const { box, r } = P, n = Math.round(box.w / 0.62), w = box.w / n;
    for (let i = 0; i < n; i++) { g.fillStyle = shade(col, (r() - 0.5) * 0.16); g.fillRect(box.x0 + i * w + w * 0.05, box.y0 - 0.2, w * 0.9, box.h + 0.4); }
  }, col, { lip: 0.6, depth: 0.5 }),
  plaster: (P, col) => P.draw((g) => {
    const { box, r } = P;
    for (let i = 0; i < 16; i++) { g.fillStyle = rgba(r() < 0.5 ? shade(col, -0.2) : '#fffaf0', 0.4); g.beginPath(); g.ellipse(box.x0 + r() * box.w, box.y0 + r() * box.h, box.h * (0.02 + r() * 0.03), box.h * (0.014 + r() * 0.02), r() * 3, 0, 7); g.fill(); }
  }),
};
// 窗：深色的框，四格亮着的玻璃，一条窗台
const pane = (P: Print, x: number, y: number, w: number, h: number, frame: string) => {
  P.layer((g) => { g.fillStyle = frame; g.fillRect(x - w * 0.12, y - h * 0.1, w * 1.24, h * 1.2); g.fillRect(x - w * 0.2, y - h * 0.18, w * 1.4, h * 0.1); }, frame, { lip: 0.7 });
  P.draw((g) => { g.fillStyle = C.lamp; g.fillRect(x, y, w, h); g.fillStyle = rgba('#fff6d8', 0.7); g.fillRect(x + w * 0.1, y + h * 0.52, w * 0.3, h * 0.36); g.fillStyle = frame; g.fillRect(x + w * 0.46, y, w * 0.08, h); g.fillRect(x, y + h * 0.46, w, h * 0.08); });
  P.glow((g) => { g.fillStyle = '#fff'; g.fillRect(x, y, w, h); });
};
// 瓦：从檐口往屋脊一排压一排，每排三种深浅
const tiles = (cols: string[], rows = 5): Paint => (P) => {
  const { box, r } = P; two(cols[2], 0.08)(P);
  for (let j = 0; j < rows; j++) P.layer((g) => {
    const h = box.h / rows, y = box.y0 + j * h, n = Math.round(box.w / (h * 1.15)), w = box.w / n;
    for (let i = -1; i <= n; i++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.beginPath(); g.roundRect(box.x0 + (i + (j % 2) * 0.5) * w + w * 0.04, y - h * 0.08, w * 0.92, h * 1.02, [w * 0.3, w * 0.3, 0, 0]); g.fill(); }
  }, cols[0], { lip: 0.6, depth: 0.55 });
};

// ---------- 每一站的屋 ----------
const TILE = { red: [C.brick, C.brickLight, C.brickDark], slate: [C.slate, C.slateLight, C.slateDark] };
export const LOOKS: Record<string, Look> = {
  mail: { wall: C.plaster, mat: 'plaster', base: C.slate, door: C.teal, roof: TILE.red, emblem: 'letter' },
  proof: { wall: C.brick, mat: 'brick', base: C.brickDark, door: C.news, roof: TILE.slate },
  type: { wall: C.kraft, mat: 'board', base: C.kraftDark, door: C.slate, roof: TILE.red },
  desk: { wall: C.plaster, mat: 'plaster', base: C.brick, door: C.brickDark, roof: TILE.slate, emblem: 'clock', dims: { wallH: 4.1 } },
  press: { wall: C.brick, mat: 'brick', base: C.slateDark, door: C.slateDark, roof: TILE.slate, emblem: 'cog', dims: { w: 7.2, wallH: 3.7 }, wide: true },
  bind: { wall: C.kraftLight, mat: 'board', base: C.kraftDark, door: C.teal, roof: TILE.slate },
  stand: { wall: C.plaster, mat: 'plaster', base: C.teal, door: C.brick, roof: TILE.red, awning: true, dims: { w: 5.4, d: 3.6, wallH: 3.0, roofH: 1.3 } },
  shed: { wall: C.kraft, mat: 'board', base: C.kraftDark, door: C.slateDark, roof: TILE.slate, wide: true, plain: true, dims: { w: 5, d: 3.6, wallH: 2.6, roofH: 1.1 } },
  town: { wall: C.plaster, mat: 'plaster', base: C.kraftDark, door: C.slate, roof: TILE.red },
  townBrick: { wall: C.brickLight, mat: 'brick', base: C.brickDark, door: C.news, roof: TILE.slate, dims: { wallH: 4.4 } },
};
const EMBLEM: Record<Emblem, (g: G, x: number, y: number, s: number) => void> = {
  letter: (g, x, y, s) => { g.fillStyle = C.cream; g.fillRect(x - s, y - s * 0.65, s * 2, s * 1.3); g.strokeStyle = C.red; g.lineWidth = s * 0.16; g.beginPath(); g.moveTo(x - s, y + s * 0.65); g.lineTo(x, y - s * 0.05); g.lineTo(x + s, y + s * 0.65); g.stroke(); },
  clock: (g, x, y, s) => { g.fillStyle = C.slateDark; g.beginPath(); g.arc(x, y, s * 1.15, 0, 7); g.fill(); g.fillStyle = C.cream; g.beginPath(); g.arc(x, y, s * 0.92, 0, 7); g.fill(); g.strokeStyle = C.ink; g.lineWidth = s * 0.16; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + s * 0.6); g.moveTo(x, y); g.lineTo(x + s * 0.42, y - s * 0.2); g.stroke(); },
  cog: (g, x, y, s) => { g.fillStyle = C.ochre; for (let i = 0; i < 8; i++) { g.save(); g.translate(x, y); g.rotate(i * PI / 4); g.fillRect(-s * 0.2, s * 0.6, s * 0.4, s * 0.55); g.restore(); } g.beginPath(); g.arc(x, y, s * 0.85, 0, 7); g.fill(); g.fillStyle = C.slateDark; g.beginPath(); g.arc(x, y, s * 0.36, 0, 7); g.fill(); },
};
export const housePaints = (L: Look): Record<'front' | 'gable' | 'roof', Paint> => ({
  front: (P) => {
    const { box } = P, cx = box.x0 + box.w / 2, dw = box.w * (L.wide ? 0.3 : 0.2), dh = box.h * (L.wide ? 0.66 : 0.58);
    two(L.wall, 0.08)(P); WALL[L.mat](P, L.wall);
    P.layer((g) => { g.fillStyle = L.base; g.fillRect(box.x0 - 0.1, box.y0 - 0.1, box.w + 0.2, box.h * 0.12 + 0.1); }, L.base, { lip: 0.7 });
    P.layer((g) => { g.fillStyle = shade(L.door, -0.3); arch(g, cx, box.y0, dw * 1.26, dh + dw * 0.13); }, shade(L.door, -0.3), { lip: 0.8 });
    P.layer((g) => { g.fillStyle = L.door; arch(g, cx, box.y0, dw, dh); }, L.door, { lip: 0.7 });
    P.draw((g) => {
      g.fillStyle = rgba(shade(L.door, -0.4), 0.7); for (const k of L.wide ? [-0.25, 0, 0.25] : [0]) g.fillRect(cx + dw * k - dw * 0.02, box.y0, dw * 0.04, dh * 0.86);
      g.fillStyle = C.ochre; g.beginPath(); g.arc(cx + dw * 0.3, box.y0 + dh * 0.42, box.h * 0.022, 0, 7); g.fill();
      if (L.emblem) EMBLEM[L.emblem](g, cx, box.y0 + box.h * 0.84, box.h * 0.085);
    });
    if (!L.plain) for (const sx of [-1, 1]) pane(P, cx + sx * box.w * 0.32 - box.w * 0.075, box.y0 + box.h * 0.36, box.w * 0.15, box.h * 0.3, shade(L.base, -0.1));
    if (L.awning) P.layer((g) => {                                  // 报亭的条纹雨棚
      const y = box.y0 + box.h * 0.74, n = 9, w = box.w * 0.96 / n;
      for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? C.cream : C.red; g.beginPath(); g.roundRect(box.x0 + box.w * 0.02 + i * w, y, w * 1.02, box.h * 0.2, [w * 0.45, w * 0.45, 0, 0]); g.fill(); }
    }, C.red, { lip: 0.9, depth: 0.9 });
    shadeIn(P, L.wall);
  },
  gable: (P) => {
    const { box } = P; two(shade(L.wall, -0.05), 0.08)(P); WALL[L.mat](P, L.wall);
    P.layer((g) => { g.fillStyle = L.base; g.fillRect(box.x0 - 0.1, box.y0 - 0.1, box.w + 0.2, box.h * 0.09 + 0.1); }, L.base, { lip: 0.7 });
    P.layer((g) => { g.fillStyle = shade(L.base, -0.1); g.beginPath(); g.arc(box.x0 + box.w / 2, box.y0 + box.h * 0.62, box.w * 0.12, 0, 7); g.fill(); }, L.base, { lip: 0.7 });
    P.draw((g) => { g.fillStyle = C.lamp; g.beginPath(); g.arc(box.x0 + box.w / 2, box.y0 + box.h * 0.62, box.w * 0.08, 0, 7); g.fill(); });
    shadeIn(P, L.wall, 0.34);
  },
  roof: tiles(L.roof),
});

/** 一种屋的尺寸：没写的用默认 */
export const dimsOf = (kind: string): Dims => ({ w: 6, d: 4.2, wallH: 3.4, roofH: 1.5, ...(LOOKS[kind] ?? LOOKS.town).dims });

// 招牌：米色的板，红圈里是第几步，后面是这一步的名字
export const signboard = (n: number, name: string) => { const w = 1.5 + [...name].length * 1.02; return piece((g, ink) => {
  g.fillStyle = ink(C.slateDark); D.rect(g, -w / 2 + 0.3, 0, 0.16, 0.5); D.rect(g, w / 2 - 0.46, 0, 0.16, 0.5);
  g.fillStyle = ink(C.ink); D.rect(g, -w / 2, 0.3, w, 1.42, 0.1);
  g.fillStyle = ink(C.cream); D.rect(g, -w / 2 + 0.09, 0.39, w - 0.18, 1.24, 0.06);
  g.fillStyle = ink(C.red); D.ell(g, -w / 2 + 0.78, 1.01, 0.46, 0.46);
  label(g, String(n), -w / 2 + 0.78, 1.01, 0.66, ink(C.cream, 'print'));
  label(g, name, 0.6, 1.01, 0.92, ink(C.ink, 'print'));
}, w + 0.3, 1.9, `sign ${name}`); };
export const chimney = () => piece((g, ink) => {
  g.fillStyle = ink(C.brickDark); D.rect(g, -0.42, 0, 0.84, 1.9); g.fillStyle = ink(C.slateDark); D.rect(g, -0.54, 1.72, 1.08, 0.3, 0.05);
  g.fillStyle = ink(C.brick, 'print'); for (const [x, y] of [[-0.3, 0.3], [0.05, 0.3], [-0.14, 0.72], [0.2, 0.72], [-0.3, 1.14], [0.05, 1.14]]) D.rect(g, x, y, 0.28, 0.2, 0.03);
}, 1.3, 2.1, 'chimney');

// ---------- 这个院子里的片：每种一个函数，返回 [轮廓, 印刷] ----------
export const K = {
  tree: (s: number, h = 8) => piece((g, ink) => {
    const r = rng(s);
    g.fillStyle = ink(C.bark); fillLimb(g, 0, 0, 0.15, h * 0.25, 0, h * 0.52, 0.85, 0.5);
    fillLimb(g, 0, h * 0.34, -0.9, h * 0.45, -1.5, h * 0.56, 0.4, 0.22); fillLimb(g, 0, h * 0.38, 0.8, h * 0.48, 1.4, h * 0.6, 0.4, 0.22);
    for (const [x, fy, rx, ry, c] of [[0, 0.66, 2.5, 1.9, C.sageDark], [-1.6, 0.58, 1.6, 1.3, C.sage], [1.6, 0.6, 1.7, 1.35, C.sage], [-0.8, 0.82, 1.6, 1.2, C.sageLight], [0.9, 0.84, 1.5, 1.15, C.sage]] as const) { g.fillStyle = ink(c); D.ell(g, x + (r() - 0.5) * 0.3, h * fy, rx, ry); }
    for (let i = 0; i < 18; i++) {                                 // 肥叶子：浅绿和土黄，角度错开
      const a = r() * PI * 2, q = Math.sqrt(r()), k = r();
      g.fillStyle = ink(k < 0.55 ? C.sageLight : k < 0.8 ? C.ochre : C.sageDark); fillLeaf(g, Math.cos(a) * q * 2.5, h * 0.7 + Math.sin(a) * q * 1.6, 0.62 + r() * 0.2, r() * PI, 0.42);
    }
    g.fillStyle = ink(C.cream, 'print'); for (let i = 0; i < 9; i++) { const a = r() * PI * 2, q = Math.sqrt(r()); D.ell(g, Math.cos(a) * q * 2.4, h * 0.7 + Math.sin(a) * q * 1.5, 0.09, 0.09); }
    g.fillStyle = ink(shade(C.bark, -0.3), 'print'); D.rect(g, -0.1, 0.5, 0.08, h * 0.2, 0.03);
  }, 7.6, h + 1.4, 'plane tree'),
  poplar: (s: number, h = 9.6) => piece((g, ink) => {
    const r = rng(s);
    g.fillStyle = ink(C.bark); D.rect(g, -0.2, 0, 0.4, h * 0.4, 0.08);
    g.fillStyle = ink(C.sageDark); D.ell(g, 0, h * 0.56, 1.25, h * 0.36); g.fillStyle = ink(C.sage); D.ell(g, -0.2, h * 0.5, 0.95, h * 0.26); g.fillStyle = ink(C.sageLight); D.ell(g, 0.15, h * 0.72, 0.7, h * 0.16);
    g.fillStyle = ink(C.sageDark, 'print'); for (let i = 0; i < 14; i++) D.ell(g, (r() - 0.5) * 1.5, h * (0.3 + r() * 0.52), 0.07, 0.22, (r() - 0.5) * 0.6);
  }, 2.9, h + 0.4, 'poplar'),
  shrub: (s: number, flower = C.cream) => piece((g, ink) => {
    const r = rng(s);
    g.fillStyle = ink(C.sageDark); D.ell(g, 0, 0.7, 1.6, 0.98); g.fillStyle = ink(C.sage); D.ell(g, -0.75, 0.55, 0.95, 0.72); D.ell(g, 0.8, 0.58, 1.0, 0.74);
    g.fillStyle = ink(C.sageLight); D.ell(g, 0.1, 1.02, 0.9, 0.55);
    for (let i = 0; i < 7; i++) { const x = (r() - 0.5) * 2.6, y = 0.42 + r() * 0.95; g.fillStyle = ink(flower, 'print'); for (let k = 0; k < 5; k++) D.ell(g, x + Math.cos(k * 1.26) * 0.12, y + Math.sin(k * 1.26) * 0.12, 0.085, 0.085); g.fillStyle = ink(C.ochre, 'print'); D.ell(g, x, y, 0.06, 0.06); }
  }, 3.6, 1.9, 'shrub'),
  hedge: (s: number, w = 5) => piece((g, ink) => {
    const r = rng(s);
    g.fillStyle = ink(C.sageDark); D.rect(g, -w / 2, 0, w, 1.25, 0.4); g.fillStyle = ink(C.sage); D.rect(g, -w / 2 + 0.2, 0.62, w - 0.4, 0.74, 0.34);
    g.fillStyle = ink(C.sageLight, 'print'); for (let i = 0; i < 26; i++) D.ell(g, (r() - 0.5) * (w - 0.6), 0.2 + r() * 1.0, 0.12, 0.07, r() * 3);
  }, w + 0.3, 1.5, 'hedge'),
  lamp: () => glowAt(piece((g, ink) => {
    g.fillStyle = ink(C.slateDark); D.rect(g, -0.36, 0, 0.72, 0.34, 0.08); D.rect(g, -0.11, 0.2, 0.22, 3.5, 0.05); D.rect(g, -0.42, 3.55, 0.84, 0.16, 0.05);
    D.poly(g, [[-0.48, 4.62], [0.48, 4.62], [0.16, 4.98], [-0.16, 4.98]]);
    g.fillStyle = ink(C.lamp); D.poly(g, [[-0.3, 3.7], [0.3, 3.7], [0.42, 4.62], [-0.42, 4.62]]);
    g.fillStyle = ink(C.slateDark, 'print'); D.rect(g, -0.03, 3.7, 0.06, 0.92);
  }, 1.2, 5.1, 'street lamp'), (g) => D.poly(g, [[-0.3, 3.7], [0.3, 3.7], [0.42, 4.62], [-0.42, 4.62]])),
  bench: () => piece((g, ink) => {
    g.fillStyle = ink(C.slateDark); D.rect(g, -1.2, 0, 0.16, 1.25, 0.04); D.rect(g, 1.04, 0, 0.16, 1.25, 0.04);
    g.fillStyle = ink(C.kraft); D.rect(g, -1.36, 0.5, 2.72, 0.2, 0.05); D.rect(g, -1.3, 0.84, 2.6, 0.18, 0.05); g.fillStyle = ink(C.kraftLight); D.rect(g, -1.3, 1.1, 2.6, 0.18, 0.05);
  }, 2.9, 1.4, 'bench'),
  crate: () => piece((g, ink) => {
    g.fillStyle = ink(C.kraft); D.rect(g, -0.85, 0, 1.7, 1.4, 0.05);
    g.fillStyle = ink(C.kraftDark); D.rect(g, -0.9, 0, 0.24, 1.4, 0.03); D.rect(g, 0.66, 0, 0.24, 1.4, 0.03); D.rect(g, -0.9, 1.2, 1.8, 0.22, 0.03); D.rect(g, -0.9, 0, 1.8, 0.2, 0.03);
    g.fillStyle = ink(C.red, 'print'); D.rect(g, -0.42, 0.56, 0.84, 0.3, 0.04); g.fillStyle = ink(C.cream, 'print'); D.rect(g, -0.3, 0.68, 0.6, 0.06);
  }, 1.9, 1.5, 'crate'),
  bundle: (n = 4) => piece((g, ink) => {                            // 捆好的报纸：一摞，十字绳，最上面一张露着报头
    for (let i = 0; i < n; i++) { g.fillStyle = ink(i % 2 ? '#e2d8c0' : C.news); D.rect(g, -0.85 + (i % 2 ? 0.07 : -0.03), i * 0.3, 1.7, 0.33, 0.06); }
    g.fillStyle = ink(C.red, 'print'); D.rect(g, -0.7, n * 0.3 - 0.2, 0.62, 0.12);
    g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.06, 0, 0.1, n * 0.3 + 0.03); for (let i = 0; i < n; i++) D.rect(g, 0.1, i * 0.3 + 0.13, 0.6, 0.035);
  }, 1.95, n * 0.3 + 0.2, 'paper bundle'),
  rolls: () => piece((g, ink) => {                                  // 卷筒纸：两卷在下一卷在上，看得见纸芯
    for (const [x, y] of [[-0.62, 0.62], [0.62, 0.62], [0, 1.66]]) {
      g.fillStyle = ink(C.news); D.ell(g, x, y, 0.62, 0.62); g.fillStyle = ink('#dccfb4', 'print'); D.ell(g, x, y, 0.44, 0.44); g.fillStyle = ink(C.news, 'print'); D.ell(g, x, y, 0.36, 0.36);
      g.fillStyle = ink(C.kraftDark); D.ell(g, x, y, 0.17, 0.17); g.fillStyle = ink(C.ink, 'print'); D.ell(g, x, y, 0.07, 0.07);
    }
  }, 2.6, 2.4, 'paper rolls'),
  barrel: () => piece((g, ink) => {                                 // 油墨桶
    g.fillStyle = ink(C.slate); D.rect(g, -0.6, 0, 1.2, 1.8, 0.16);
    g.fillStyle = ink(C.slateDark); D.rect(g, -0.65, 0.42, 1.3, 0.16, 0.05); D.rect(g, -0.65, 1.22, 1.3, 0.16, 0.05);
    g.fillStyle = ink(C.cream); D.rect(g, -0.36, 0.66, 0.72, 0.48, 0.05); label(g, '墨', 0, 0.9, 0.4, ink(C.ink, 'print'));
  }, 1.4, 1.9, 'ink barrel'),
  sack: () => piece((g, ink) => {                                   // 邮袋
    g.fillStyle = ink('#b9a888'); D.ell(g, 0, 0.72, 0.86, 0.78); D.poly(g, [[-0.3, 1.3], [0.3, 1.3], [0.42, 1.82], [-0.42, 1.82]]);
    g.fillStyle = ink(C.ink); D.rect(g, -0.3, 1.32, 0.6, 0.11, 0.04);
    g.fillStyle = ink(C.red, 'print'); D.rect(g, -0.72, 0.6, 1.44, 0.14); g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.3, 0.9, 0.6, 0.05); D.rect(g, -0.2, 0.36, 0.4, 0.05);
  }, 1.8, 1.9, 'mail sack'),
  mailbox: () => piece((g, ink) => {
    g.fillStyle = ink(C.brickDark); D.rect(g, -0.6, 0, 1.2, 0.26, 0.05); g.fillStyle = ink(C.red); D.rect(g, -0.5, 0.2, 1.0, 1.75, 0.1);
    g.fillStyle = ink(C.brickDark); D.rect(g, -0.6, 1.86, 1.2, 0.36, 0.18);
    g.fillStyle = ink(C.cream); D.rect(g, -0.34, 1.26, 0.68, 0.34, 0.04); g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.26, 1.4, 0.52, 0.07); D.rect(g, -0.2, 0.62, 0.4, 0.4, 0.04);
  }, 1.3, 2.3, 'mailbox'),
  typecase: () => piece((g, ink) => {                               // 字架：一格一格的抽屉，顶上几颗铅字
    g.fillStyle = ink(C.kraftDark); D.rect(g, -1.15, 0, 2.3, 2.0, 0.06);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { g.fillStyle = ink((i + j) % 3 ? C.kraft : C.kraftLight); D.rect(g, -1.02 + i * 0.7, 0.14 + j * 0.46, 0.64, 0.38, 0.03); }
    g.fillStyle = ink(C.ochre, 'print'); for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) D.ell(g, -0.7 + i * 0.7, 0.33 + j * 0.46, 0.05, 0.05);
    g.fillStyle = ink(C.slate); D.rect(g, -0.8, 2.0, 0.36, 0.36, 0.03); D.rect(g, -0.3, 2.0, 0.36, 0.3, 0.03); g.fillStyle = ink(C.slateLight); D.rect(g, 0.3, 2.0, 0.4, 0.4, 0.03);
  }, 2.5, 2.5, 'type case'),
  line: () => piece((g, ink) => {                                   // 晾清样的绳子
    g.fillStyle = ink(C.bark); D.rect(g, -2.0, 0, 0.2, 3.1, 0.05); D.rect(g, 1.8, 0, 0.2, 3.1, 0.05); D.rect(g, -2.0, 2.72, 4.0, 0.1);
    for (const [x, h, t] of [[-1.45, 1.5, 0], [-0.5, 1.7, 1], [0.45, 1.4, 0], [1.3, 1.6, 1]]) {
      g.fillStyle = ink(t ? C.news : C.cream); D.rect(g, x - 0.38, 2.76 - h, 0.76, h, 0.03);
      g.fillStyle = ink(C.ink, 'print'); for (let k = 0; k < 5; k++) D.rect(g, x - 0.27, 2.5 - h * 0.16 * k - 0.2, 0.54 - (k % 2) * 0.14, 0.04);
      g.fillStyle = ink(C.red, 'print'); D.rect(g, x - 0.06, 2.66, 0.12, 0.2, 0.03); if (t) D.ell(g, x + 0.16, 2.76 - h + 0.25, 0.1, 0.1);
    }
  }, 4.3, 3.2, 'proof line'),
  rack: () => piece((g, ink) => {                                   // 报架
    g.fillStyle = ink(C.slateDark); D.poly(g, [[-1.0, 0], [-0.8, 0], [-0.62, 2.3], [-0.8, 2.3]]); D.poly(g, [[1.0, 0], [0.8, 0], [0.62, 2.3], [0.8, 2.3]]);
    for (let j = 0; j < 3; j++) { g.fillStyle = ink(C.slate); D.rect(g, -0.9, 0.32 + j * 0.66, 1.8, 0.1); for (let i = 0; i < 3; i++) { g.fillStyle = ink(i === j ? C.cream : C.news); D.rect(g, -0.78 + i * 0.53, 0.4 + j * 0.66, 0.48, 0.5, 0.02); } }
    g.fillStyle = ink(C.red, 'print'); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) D.rect(g, -0.73 + i * 0.53, 0.76 + j * 0.66, 0.38, 0.08);
    g.fillStyle = ink(C.ink, 'print'); for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { D.rect(g, -0.73 + i * 0.53, 0.64 + j * 0.66, 0.38, 0.03); D.rect(g, -0.73 + i * 0.53, 0.54 + j * 0.66, 0.26, 0.03); }
  }, 2.2, 2.4, 'news rack'),
  bike: () => piece((g, ink) => {                                   // 送报的自行车：前筐里一卷报
    for (const x of [-1.05, 1.05]) { g.fillStyle = ink(C.ink); D.ell(g, x, 0.62, 0.62, 0.62); g.fillStyle = ink(C.ground, 'print'); D.ell(g, x, 0.62, 0.46, 0.46); g.fillStyle = ink(C.grey, 'print'); D.rect(g, x - 0.44, 0.6, 0.88, 0.04); D.rect(g, x - 0.02, 0.18, 0.04, 0.88); D.ell(g, x, 0.62, 0.08, 0.08); }
    g.fillStyle = ink(C.teal); D.poly(g, [[-1.05, 0.56], [-1.05, 0.7], [-0.2, 1.42], [0.62, 1.42], [1.1, 0.7], [1.0, 0.6], [0.5, 1.26], [-0.1, 1.26], [-0.9, 0.56]]); D.poly(g, [[-0.26, 0.6], [-0.1, 0.6], [0.06, 1.3], [-0.1, 1.3]]);
    g.fillStyle = ink(C.ink); D.rect(g, -0.5, 1.4, 0.56, 0.14, 0.06); D.rect(g, 0.6, 1.36, 0.1, 0.5); D.rect(g, 0.4, 1.8, 0.5, 0.1, 0.05);
    g.fillStyle = ink(C.kraft); D.rect(g, 0.86, 1.1, 0.8, 0.62, 0.06); g.fillStyle = ink(C.news); D.rect(g, 0.98, 1.6, 0.56, 0.34, 0.08); g.fillStyle = ink(C.red, 'print'); D.rect(g, 1.04, 1.76, 0.44, 0.07);
  }, 3.5, 2.1, 'bicycle'),
  board: () => piece((g, ink) => {                                  // 贴版样的布告板
    g.fillStyle = ink(C.bark); D.rect(g, -1.1, 0, 0.18, 2.5, 0.04); D.rect(g, 0.92, 0, 0.18, 2.5, 0.04);
    g.fillStyle = ink(C.slate); D.rect(g, -1.3, 0.9, 2.6, 1.7, 0.06);
    g.fillStyle = ink(C.cream); D.rect(g, -1.1, 1.1, 0.8, 1.3, 0.02); g.fillStyle = ink(C.news); D.rect(g, -0.16, 1.5, 0.62, 0.9, 0.02); g.fillStyle = ink(C.ochre); D.rect(g, 0.56, 1.1, 0.56, 0.74, 0.02);
    g.fillStyle = ink(C.ink, 'print'); for (let k = 0; k < 6; k++) D.rect(g, -1.0, 1.24 + k * 0.17, 0.6 - (k % 3) * 0.1, 0.035); for (let k = 0; k < 3; k++) D.rect(g, -0.08, 1.64 + k * 0.2, 0.46, 0.035);
    g.fillStyle = ink(C.red, 'print'); D.rect(g, -1.0, 2.24, 0.6, 0.09); D.ell(g, 0.15, 2.3, 0.06, 0.06); D.ell(g, 0.84, 1.74, 0.06, 0.06);
  }, 2.8, 2.7, 'notice board'),
  tub: (s: number) => piece((g, ink) => {
    const r = rng(s);
    g.fillStyle = ink(C.sageDark); D.ell(g, 0, 1.12, 0.92, 0.6); g.fillStyle = ink(C.sage); D.ell(g, -0.3, 1.26, 0.5, 0.4); D.ell(g, 0.4, 1.2, 0.46, 0.36);
    g.fillStyle = ink(C.brick); D.poly(g, [[-0.62, 0], [0.62, 0], [0.76, 0.84], [-0.76, 0.84]]); g.fillStyle = ink(C.brickDark); D.rect(g, -0.8, 0.72, 1.6, 0.17, 0.05);
    for (let i = 0; i < 6; i++) { g.fillStyle = ink(i % 2 ? C.cream : C.ochre, 'print'); D.ell(g, (r() - 0.5) * 1.4, 1.05 + r() * 0.5, 0.1, 0.1); }
  }, 1.9, 1.8, 'flower tub'),
  pigeon: (flip = 1) => piece((g, ink) => {
    g.fillStyle = ink(C.grey); D.ell(g, 0, 0.34, 0.4, 0.24); D.ell(g, 0.3 * flip, 0.56, 0.17, 0.17); D.poly(g, [[-0.3 * flip, 0.42], [-0.66 * flip, 0.34], [-0.3 * flip, 0.22]]);
    g.fillStyle = ink(C.slate); D.ell(g, -0.06 * flip, 0.36, 0.26, 0.13, -0.2 * flip); g.fillStyle = ink(C.brick); D.rect(g, -0.05, 0, 0.05, 0.16); D.rect(g, 0.07, 0, 0.05, 0.16);
    g.fillStyle = ink(C.ochre, 'print'); D.poly(g, [[0.44 * flip, 0.58], [0.58 * flip, 0.54], [0.44 * flip, 0.5]]); g.fillStyle = ink(C.ink, 'print'); D.ell(g, 0.34 * flip, 0.6, 0.03, 0.03);
  }, 1.4, 0.8, 'pigeon'),
  cat: () => piece((g, ink) => {
    g.fillStyle = ink(C.ochre); D.ell(g, 0, 0.48, 0.42, 0.5); D.ell(g, 0.06, 1.06, 0.3, 0.27); D.poly(g, [[-0.16, 1.22], [-0.2, 1.5], [0, 1.3]]); D.poly(g, [[0.28, 1.22], [0.32, 1.5], [0.12, 1.3]]);
    fillLimb(g, -0.3, 0.14, -0.74, 0.1, -0.7, 0.62, 0.15, 0.1);
    g.fillStyle = ink(C.cream, 'print'); D.ell(g, 0.06, 0.52, 0.2, 0.3); g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.04, 1.1, 0.035, 0.045); D.ell(g, 0.17, 1.1, 0.035, 0.045);
    g.fillStyle = ink(C.kraftDark, 'print'); D.rect(g, -0.36, 0.5, 0.2, 0.05); D.rect(g, -0.38, 0.66, 0.18, 0.05);
  }, 1.7, 1.6, 'cat'),
  desk: () => piece((g, ink) => {                                   // 主编的桌子：绿罩灯、一叠稿、一枚红章
    g.fillStyle = ink(C.kraftDark); D.rect(g, -1.2, 0, 0.2, 1.1); D.rect(g, 1.0, 0, 0.2, 1.1); g.fillStyle = ink(C.kraft); D.rect(g, -1.35, 1.0, 2.7, 0.22, 0.05); g.fillStyle = ink(C.kraftDark); D.rect(g, -1.1, 0.5, 2.2, 0.5);
    g.fillStyle = ink(C.news); D.rect(g, -1.0, 1.22, 0.9, 0.2, 0.03); g.fillStyle = ink(C.cream); D.rect(g, -0.95, 1.4, 0.86, 0.1, 0.03);
    g.fillStyle = ink(C.slateDark); D.rect(g, 0.62, 1.22, 0.36, 0.08); D.rect(g, 0.76, 1.22, 0.08, 0.6); g.fillStyle = ink(C.tealDark); D.poly(g, [[0.42, 1.72], [1.18, 1.72], [1.02, 2.06], [0.58, 2.06]]);
    g.fillStyle = ink(C.red); D.rect(g, 0.08, 1.22, 0.3, 0.34, 0.05); g.fillStyle = ink(C.ochre, 'print'); D.ell(g, -0.3, 0.75, 0.06, 0.06); D.ell(g, 0.3, 0.75, 0.06, 0.06);
  }, 2.9, 2.2, 'editor desk'),
  person: ({ coat, trim, hat, hair = C.bark, extra }: { coat: string; trim: string; hat?: string; hair?: string; extra?: Draw }) => piece((g, ink) => {       // 头比真人大一号，手臂贴着身子
    g.fillStyle = ink(C.ink); D.rect(g, -0.34, 0, 0.28, 0.9, 0.1); D.rect(g, 0.06, 0, 0.28, 0.9, 0.1);
    g.fillStyle = ink(shade(coat, -0.2)); D.rect(g, -0.68, 0.95, 0.3, 1.0, 0.15); D.rect(g, 0.38, 0.95, 0.3, 1.0, 0.15);
    g.fillStyle = ink(coat); D.rect(g, -0.5, 0.7, 1.0, 1.4, 0.3);
    g.fillStyle = ink(trim); D.rect(g, -0.5, 1.02, 1.0, 0.14); D.poly(g, [[-0.26, 2.1], [0.26, 2.1], [0, 1.72]]);
    g.fillStyle = ink(C.skin); D.ell(g, 0, 2.56, 0.5, 0.5);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.17, 2.54, 0.055, 0.07); D.ell(g, 0.17, 2.54, 0.055, 0.07); D.rect(g, -0.09, 2.3, 0.18, 0.04, 0.02);
    if (hat) { g.fillStyle = ink(hat); D.rect(g, -0.5, 2.82, 1.0, 0.36, 0.18); D.rect(g, -0.1, 2.78, 0.82, 0.12, 0.05); } else { g.fillStyle = ink(hair); D.ell(g, 0, 2.9, 0.48, 0.22); }
    if (extra) extra(g, ink);
  }, 2.6, 3.4, 'person'),
  // 远处的一排街屋：只是个剪影，镜头会把它虚掉
  street: (s: number) => piece((g, ink) => {
    const r = rng(s); let x = -6.4;
    for (let i = 0; i < 4; i++) {
      const w = 2.7 + r() * 1.1, h = 4.6 + r() * 2.2, wall = [C.plaster, C.brickLight, C.kraftLight, '#d9cdb4'][Math.floor(r() * 4)], roof = r() < 0.5 ? C.brick : C.slate;
      g.fillStyle = ink(wall); D.rect(g, x, 0, w, h); g.fillStyle = ink(roof); D.poly(g, [[x - 0.2, h], [x + w + 0.2, h], [x + w * 0.5, h + 1.5 + r() * 0.5]]);
      if (r() < 0.6) { g.fillStyle = ink(C.brickDark); D.rect(g, x + w * 0.66, h + 0.3, 0.44, 1.5); }
      g.fillStyle = ink(C.slate, 'print'); for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) D.rect(g, x + w * (0.2 + k * 0.4), h * (0.34 + j * 0.3), w * 0.2, h * 0.16);
      g.fillStyle = ink(shade(wall, -0.35), 'print'); D.rect(g, x + w * 0.38, 0, w * 0.24, h * 0.22);
      x += w + 0.06;
    }
  }, 14.6, 9.6, 'street row'),
  // ---- 状态牌 ----
  flag: () => piece((g, ink) => {                                   // 开工旗
    g.fillStyle = ink(C.slateDark); D.rect(g, -0.3, 0, 0.6, 0.24, 0.06); D.rect(g, -0.09, 0, 0.18, 4.6, 0.05); D.ell(g, 0, 4.66, 0.16, 0.16);
    g.fillStyle = ink(C.red); D.poly(g, [[0.06, 4.42], [2.0, 4.2], [1.52, 3.72], [2.0, 3.24], [0.06, 3.02]]);
    g.fillStyle = ink(C.cream); D.ell(g, 0.66, 3.72, 0.36, 0.36); g.fillStyle = ink(C.red, 'print'); D.ell(g, 0.66, 3.72, 0.15, 0.15);
  }, 4.4, 4.9, 'working flag'),
  tick: () => piece((g, ink) => {                                   // 完成戳
    g.fillStyle = ink(C.slateDark); D.rect(g, -0.09, 0, 0.18, 1.5, 0.05); D.rect(g, -0.26, 0, 0.52, 0.2, 0.05);
    g.fillStyle = ink(C.tealDark); D.ell(g, 0, 2.3, 0.98, 0.98); g.fillStyle = ink(C.cream); D.ell(g, 0, 2.3, 0.8, 0.8);
    g.fillStyle = ink(C.teal); D.poly(g, [[-0.5, 2.32], [-0.3, 2.54], [-0.08, 2.24], [0.4, 2.82], [0.6, 2.62], [-0.06, 1.8]]);
  }, 2.2, 3.4, 'done stamp'),
  gate: () => piece((g, ink) => {                                   // 关口的路障：斜条纹的横板，两只脚，顶上一块"停"
    g.fillStyle = ink(C.slateDark); D.poly(g, [[-1.5, 0], [-1.26, 0], [-1.0, 1.5], [-1.24, 1.5]]); D.poly(g, [[1.5, 0], [1.26, 0], [1.0, 1.5], [1.24, 1.5]]);
    g.fillStyle = ink(C.cream); D.rect(g, -1.7, 0.72, 3.4, 0.62, 0.06);
    g.fillStyle = ink(C.red, 'print'); for (let i = 0; i < 6; i++) D.poly(g, [[-1.62 + i * 0.6, 0.76], [-1.34 + i * 0.6, 0.76], [-1.04 + i * 0.6, 1.3], [-1.32 + i * 0.6, 1.3]]);
    g.fillStyle = ink(C.red); D.ell(g, 0, 1.92, 0.62, 0.62); g.fillStyle = ink(C.cream, 'print'); D.ell(g, 0, 1.92, 0.5, 0.5); label(g, '停', 0, 1.92, 0.6, ink(C.red, 'print'));
  }, 3.6, 2.6, 'gate barrier'),
  pin: () => piece((g, ink) => {                                    // 选中签：杆子上挂一面墨色的燕尾幡，幡上一个朝下的米色三角；要高过门口的东西
    g.fillStyle = ink(C.ink); D.rect(g, -0.3, 0, 0.6, 0.22, 0.05); D.rect(g, -0.09, 0, 0.18, 4.5, 0.05);
    D.poly(g, [[-0.95, 4.5], [0.95, 4.5], [0.95, 2.5], [0, 3.05], [-0.95, 2.5]]);
    g.fillStyle = ink(C.cream); D.poly(g, [[-0.5, 4.12], [0.5, 4.12], [0, 3.4]]);
  }, 2.2, 4.7, 'selected pin'),
};

/** 稿车的几张卡，车头朝 +x */
export function cartPieces() {
  const side = piece((g, ink) => {
    g.fillStyle = ink(C.tealDark); D.rect(g, -1.25, 0, 2.5, 0.16, 0.04); g.fillStyle = ink(C.teal); D.rect(g, -1.25, 0.1, 2.5, 0.86, 0.08);
    g.fillStyle = ink(C.cream); D.rect(g, -1.15, 0.56, 2.3, 0.16); g.fillStyle = ink(C.tealDark); D.poly(g, [[-1.25, 0.7], [-1.25, 0.94], [-1.86, 1.42], [-1.98, 1.26]]);
    g.fillStyle = ink(C.red); D.ell(g, 0.62, 0.52, 0.3, 0.3); label(g, '稿', 0.62, 0.52, 0.36, ink(C.cream, 'print'));
  }, 4.2, 1.5, 'cart side');
  const end = piece((g, ink) => { g.fillStyle = ink(C.tealDark); D.rect(g, -0.62, 0, 1.24, 0.96, 0.06); g.fillStyle = ink(C.teal); D.rect(g, -0.5, 0.12, 1.0, 0.72, 0.05); g.fillStyle = ink(C.cream, 'print'); D.rect(g, -0.44, 0.56, 0.88, 0.14); }, 1.3, 1.0, 'cart end');
  const deck: Piece = [shape.rect(2.5, 1.3), (P) => { two(C.kraft, 0.06)(P); WALL.board(P, C.kraft); }];
  const wheel = piece((g, ink) => {
    g.fillStyle = ink(C.ink); D.ell(g, 0, 0.56, 0.56, 0.56); g.fillStyle = ink(C.kraftLight, 'print'); D.ell(g, 0, 0.56, 0.4, 0.4);
    g.fillStyle = ink(C.ink, 'print'); for (let k = 0; k < 3; k++) { g.save(); g.translate(0, 0.56); g.rotate(k * PI / 3); g.fillRect(-0.4, -0.04, 0.8, 0.08); g.restore(); }
    g.fillStyle = ink(C.red, 'print'); D.ell(g, 0, 0.56, 0.12, 0.12);
  }, 1.2, 1.16, 'cart wheel');
  const loadSide = (w: number) => piece((g, ink) => {
    g.fillStyle = ink(C.news); D.rect(g, -w / 2, 0, w, 0.72, 0.03); g.fillStyle = ink('#d9cdb2', 'print'); for (let k = 1; k < 6; k++) D.rect(g, -w / 2, k * 0.12 - 0.01, w, 0.025);
    g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.05, 0, 0.1, 0.72);
  }, w + 0.1, 0.76, 'load side');
  const loadTop: Piece = [shape.rect(1.5, 0.94), (P) => {
    const { box } = P; two(C.news, 0.04)(P);
    P.draw((g) => { g.fillStyle = C.red; g.fillRect(box.x0 + 0.12, box.y0 + box.h - 0.3, box.w - 0.24, 0.18); g.fillStyle = rgba(C.ink, 0.75); for (let k = 0; k < 4; k++) g.fillRect(box.x0 + 0.12, box.y0 + 0.1 + k * 0.12, box.w * (k % 2 ? 0.5 : 0.76), 0.045); g.fillRect(box.x0 + box.w / 2 - 0.05, box.y0, 0.1, box.h); });
  }];
  const pennant = piece((g, ink) => { g.fillStyle = ink(C.slateDark); D.rect(g, -0.06, 0, 0.12, 1.9, 0.03); g.fillStyle = ink(C.red); D.poly(g, [[0.04, 1.86], [0.9, 1.6], [0.04, 1.34]]); }, 2.0, 2.0, 'cart pennant');
  return { side, end, deck, wheel, loadSide, loadTop, pennant };
}

// ---------- 地面 ----------
/** 地面的印刷：石板、路、路上的箭头、停靠位的号、砂砾。交给 <Ground draw> */
export const printYard = (plan: Plan) => ({ g, ppu, X, Z, rnd: r, washes, torn, bandOf, drifts }: GroundTools): void => {
  const { lane, depot, stops, spots } = plan;
  washes([C.ground, C.ground, C.groundDark, '#d3d0c6', C.ground]);
  // 错缝的石板：成片地印，不铺满
  for (let k = 0; k < 46; k++) {
    const cx = -54 + r() * 108, cz = -46 + r() * 76, a = (r() - 0.5) * 0.3, cols = 3 + Math.floor(r() * 4), rows = 2 + Math.floor(r() * 3);
    g.save(); g.translate(X(cx), Z(cz)); g.rotate(a);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (r() < 0.22) continue;
      g.fillStyle = rgba(r() < 0.5 ? '#fbf5e6' : C.groundDark, 0.28 + r() * 0.22);
      g.beginPath(); g.roundRect((i + (j % 2) * 0.5) * 1.5 * ppu, j * 1.0 * ppu, 1.36 * ppu, 0.86 * ppu, 0.12 * ppu); g.fill();
    }
    g.restore();
  }
  // 门口到路上的一小段石板
  for (const p of spots) {
    const z1 = plan.at(plan.near(p.x, p.back)).z;
    torn([[p.x - 1.5, p.z - 0.2], [p.x + 1.5, p.z - 0.2], [p.x + 1.9, z1], [p.x - 1.9, z1]], rgba(C.lane, 0.9), 'rgba(255,250,236,0.55)');
  }
  // 路：外面一圈深一色的边，里面是发白的石板
  torn(bandOf(lane.pts, 2.05), C.laneEdge, 'rgba(250,244,228,0.5)');
  torn(bandOf(lane.pts, 1.7), C.lane, 'rgba(255,250,236,0.75)');
  g.strokeStyle = rgba(C.laneEdge, 0.55); g.lineWidth = 0.05 * ppu; g.lineCap = 'round';
  for (let s = 1; s < plan.length; s += 1.15 + r() * 0.5) {          // 石板缝：横着的短线，长短不齐
    const p = plan.at(s), w = 0.7 + r() * 0.85, o = (r() - 0.5) * 0.9;
    g.beginPath(); g.moveTo(X(p.x - p.tz * (o - w)), Z(p.z + p.tx * (o - w))); g.lineTo(X(p.x - p.tz * (o + w)), Z(p.z + p.tx * (o + w))); g.stroke();
  }
  // 路上的箭头：流程往哪边走
  g.strokeStyle = rgba(C.brick, 0.5); g.lineWidth = 0.2 * ppu; g.lineJoin = 'round';
  for (let s = depot - 6; s < stops.at(-1)! + 14; s += 3.1) {
    if ([depot, ...stops].some((q) => Math.abs(q - s) < 2.4)) continue;
    const p = plan.at(s), tip = [p.x + p.tx * 0.45, p.z + p.tz * 0.45];
    g.beginPath();
    for (const sd of [-1, 1]) { const bx = p.x - p.tx * 0.3 - p.tz * 0.62 * sd, bz = p.z - p.tz * 0.3 + p.tx * 0.62 * sd; (sd < 0 ? g.moveTo : g.lineTo).call(g, X(bx), Z(bz)); if (sd < 0) g.lineTo(X(tip[0]), Z(tip[1])); }
    g.stroke();
  }
  // 停靠位：路面上一圈虚线和这一站的号
  [depot, ...stops].forEach((s, i) => {
    const p = plan.at(s);
    g.save(); g.translate(X(p.x), Z(p.z)); g.rotate(p.tx < 0 ? Math.atan2(-p.tz, -p.tx) : Math.atan2(p.tz, p.tx)); // 前排往左走：掉个头，字才不倒
    g.strokeStyle = rgba(C.slate, 0.5); g.lineWidth = 0.09 * ppu; g.setLineDash([0.42 * ppu, 0.3 * ppu]);
    g.beginPath(); g.roundRect(-1.9 * ppu, -1.05 * ppu, 3.8 * ppu, 2.1 * ppu, 0.35 * ppu); g.stroke(); g.setLineDash([]);
    g.fillStyle = rgba(C.slate, 0.42); g.font = `900 ${1.25 * ppu}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(i ? String(i) : '起', 0, 0.06 * ppu);
    g.restore();
  });
  drifts((x, y) => {                                                // 砂砾和石缝里的草，成片聚着
    const k = r();
    if (k < 0.6) { g.fillStyle = rgba(k < 0.3 ? '#a89c86' : '#fbf5e6', 0.6); g.beginPath(); g.ellipse(x, y, 1.4 + r() * 1.6, 1 + r(), r() * 3, 0, 7); g.fill(); }
    else { g.strokeStyle = rgba(k < 0.85 ? C.sage : C.sageDark, 0.65); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 4); g.stroke(); }
  });
};
