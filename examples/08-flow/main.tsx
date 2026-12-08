/*
PAPER SPEC：流程工坊（示例 08）
BRIEF    一个能操控的流程工具，做成纸模：一条流程是一条送稿的路，每一步是路边一座纸屋。示例流程"出一期小报"，
         地方是老城里一家小报馆的院子，晴天上午，安静、手工、细节讲究。必须有：每一步一站、稿车、每站的状态牌
         （开工旗、完成戳、关口路障）。不能有：天空、地平线、发光的面板、一直晃的东西。没有参考图，全从题目推。
SUBJECT  报馆的院子。特别之处：状态就是纸的开合。开工旗立起来，完成戳立起来，放行了路障倒下，跳过的那座屋整个折平。
         先看的是后排第一站门口的稿车。
STOCK    卡纸，纤维量用默认；纸色 #f2eee4（比默认冷一点的米白，衬新闻纸）
PALETTE  地 #dcdad5 / #c4c1b8（发白的石板，写得偏灰，镜头的调色会把它带暖）；路 #eeebe3；主色一族：砖红 #b9523a #8c3b2b #d0694a；
         对比：石板蓝 #3f4b5c #5b6a7e、新闻纸 #efe6d2、牛皮纸 #c39a62；点缀：灰绿 #7f946a #56704f、青 #3f7f7a、土黄 #d2a544；
         一点暖光：窗 #f6c453；墨 #2b2420；影子漏色 #8f6a52；远处 #cbbfa6
LIGHT    主光 #fff0d8（上午的光，比台架默认的白），从左上、略朝镜头（台架默认方向，仰角约 45°）；正面补光约 0.3；影子暖棕；白天不点灯
LENS     fov 26，俯角 47，清晰带约 42% 画高，跟着稿车在前后两排之间移；底边压着虚掉的大树冠和灌木
FORMAT   网页，跟窗口走，按 16:9 构图（16:10 也看得全）；竖屏只保证不坏
GROUND   石板院子：三层水渍、成片的错缝石板、砂砾；没有水
LAYOUT   路从左上进来，后排从左到右，右边拐下来，前排从右到左，再从左下出去；路上印着指方向的箭头。
         屋都在路的后面，稿车停在门口不会被挡；两排之间只放矮东西。约 26 种片
MOTION   立起约 0.25 秒，过冲，颤两下；合上更软；整页按远近错开。稿车沿路走，车轮转；平时只有树有一点风
LIFE     落叶和碎纸、印刷间烟囱的烟、云影；地上站着鸽子和一只猫
TYPES    屋：盒式折（山墙顶），屋脊上立招牌；树、路障、选中签：十字插；其余：单卡；稿车：十来张卡拼的小模型
SOUND    台架自带的纸声，可关；没有音乐
BANNED   look.md 第 12 节全部；另外：悬浮的图标、发光描边、一直转的加载圈
QA       整页立起来的全景；一站的近景（试卡）；等放行、打回、跳过各一张

接线：纸模的台架（papercraft/harness.js，原样）管渲染器、灯、镜头、时钟；qi3d 用"嵌进已有 three 场景"的
模式挂在它的场景里，管三件事：流程状态（createStore）、状态到纸片的对应（组件 + 副作用）、点选（指针事件）。
*/
import { createRoot, createStore, flush, useEffect, useFrame, useState } from 'qi3d';
import { useCursor } from 'qi3d/kit';
import { createHarness } from 'papercraft/harness.js';
import * as P2 from 'papercraft/lib/paperkit-2d.js';
import { boxFold, makeCard } from 'papercraft/lib/paperkit-3d.js';
import { createLife } from 'papercraft/lib/paper-life.js';
import {
  MODES, STEPS, approve, backOf, createFlow, describe, locked, modesOf, pause, progress, reject, reset, sanitizeModes, setMode, start,
  stepOnce, stepState, tick,
} from './model.ts';
import type { Group, Object3D } from 'three';
import type { Flow, Mode, Modes, StepState } from './model.ts';

// 纸模库没有类型声明：这个文件靠它的那几样东西，形状写在这里
type G = CanvasRenderingContext2D;
type Pt = [x: number, y: number];
type Ink = (color: string, layer?: 'print') => string;
type Draw = (g: G, ink: Ink) => void;
type Print = {
  box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number };
  r(): number;
  gradient(from: string, to: string, at: number): void;
  felt(amount: number): void;
  innerShade(color: string, options: { alpha: number; blurPx: number }): void;
  layer(draw: (g: G) => void, color: string, options?: { lip?: number; depth?: number }): void;
  draw(draw: (g: G) => void): void;
  glow(draw: (g: G) => void): void;
};
type Paint = (P: Print) => void;
type Piece = [outline: Pt[], paint: Paint];
type Hinge = { group: Group; open: boolean; p: number; order: number; jit: number }; // 台架上的一个折页
type Ground = {
  g: G; ppu: number; rnd(): number;
  X(x: number): number; Z(z: number): number;
  washes(colors: string[]): void;
  torn(outline: number[][], fill: string, edge: string): void;
  bandOf(points: Pt[], half: number): Pt[];
  drifts(draw: (x: number, y: number) => void): void;
};

// ---------- 状态：流程 + 选中的那一步，每步的模式存在浏览器本地 ----------
const KEY = 'qi3d-flow-v1';
function loadModes(): Modes {
  try {
    return sanitizeModes(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return {}; // 存的东西坏了，或者浏览器不给读：用流程自带的模式
  }
}

type FlowStore = {
  flow: Flow;
  selected: string | null; // 选中的那一步的 id
  stage: 'flat' | 'rising' | 'up'; // 整页纸：flat 还平着 / rising 正在立起来 / up 立好了
  epoch: number; // 台架每重放一次加一，让每个折页重新对一遍状态
  act<A extends unknown[]>(fn: (flow: Flow, ...args: A) => Flow, ...args: A): void;
  select(id: string | null): void;
};

const useFlow = createStore<FlowStore>((set, get) => ({
  flow: createFlow(STEPS, loadModes()),
  selected: null,
  stage: 'flat',
  epoch: 0,
  act(fn, ...args) {
    const { flow } = get(), next = fn(flow, ...args);
    if (next !== flow) set({ flow: next });
  },
  select: (id) => set({ selected: id }),
}));
const { act, select } = useFlow.getState();

// ---------- 色 ----------
const C = {
  ground: '#dcdad5', groundDark: '#c4c1b8', lane: '#eeebe3', laneEdge: '#aaa59a',
  brick: '#b9523a', brickDark: '#8c3b2b', brickLight: '#d0694a',
  slate: '#3f4b5c', slateLight: '#5b6a7e', slateDark: '#333d4b',
  news: '#efe6d2', plaster: '#e9dcc0', kraft: '#c39a62', kraftDark: '#9a7444', kraftLight: '#d6b17c',
  sage: '#7f946a', sageDark: '#56704f', sageLight: '#a3b182', teal: '#3f7f7a', tealDark: '#2c5f5b', ochre: '#d2a544',
  red: '#c8402f', cream: '#f6efdc', lamp: '#f6c453', ink: '#2b2420', bark: '#6a4a36', skin: '#f0d6b4', grey: '#8d8f98',
};

// ---------- 台架 ----------
const FOCUS = [0, 1.2, -4.3]; // 镜头对焦的地方；稿车走到哪一排，它就往哪一排偏一点
const H = createHarness({
  ground: C.ground, stock: '#f2eee4', autoOpen: false, focus: FOCUS,
  bounds: { x0: -58, x1: 58, z0: -52, z1: 34 },
  view: { pitch: 47, dist: 66, target: [0, 1.5, -0.5] },
  light: { key: '#fff0d8', fill: '#e2e4de', sky: '#f3f1e8', leak: '#8f6a52' }, // 上午的光：比台架默认的白一些，不然整页偏黄
  // 清晰带比纸模的惯例宽：这是个工具，两排的招牌都得看得清
  lens: { focusBand: 0.42, ramp: 0.38, haze: '#cbbfa6', greenDesat: 0.15, tint: [0.99, 0.995, 1.0], saturation: 0.92, aoTint: '#4a3626', shadowTint: '#33261c' },
});
const PI = Math.PI, D = P2.draw2;
const rnd = P2.rng(8);
const between = (a: number, b: number) => a + rnd() * (b - a);
const seed = (): number => Math.floor(rnd() * 1e6);
const piece = (draw: Draw, w: number, h: number, name: string): Piece => P2.drawnPiece(draw, { w, h, name });

// ---------- 路：后排从左到右，右边拐下来，前排从右到左 ----------
const LANE: { pts: Pt[]; dist(x: number, z: number): number } = P2.pathLine([
  [-52, -7.8], [-38, -6.2], [-27, -7.0], [-22.5, -6.7], [-16.5, -6.4], [-5.5, -5.9], [5.5, -6.6], [16.5, -6.0], [21.4, -4.5], [23.2, 0.6],
  [20.6, 5.7], [15.6, 7.6], [11, 7.2], [0, 8.0], [-11, 7.2], [-21, 8.2], [-36, 7.3], [-52, 8.4],
], { step: 0.4 });
const ARC = [0];
for (let i = 1; i < LANE.pts.length; i++) ARC.push(ARC[i - 1] + Math.hypot(LANE.pts[i][0] - LANE.pts[i - 1][0], LANE.pts[i][1] - LANE.pts[i - 1][1]));
/** 沿路走了 s 这么远的地方：位置和前进方向 */
function laneAt(s: number) {
  s = Math.min(ARC.at(-1)!, Math.max(0, s));
  let i = 1;
  while (i < ARC.length - 1 && ARC[i] < s) i++;
  const [ax, az] = LANE.pts[i - 1], [bx, bz] = LANE.pts[i], L = ARC[i] - ARC[i - 1] || 1, k = (s - ARC[i - 1]) / L;
  return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, tx: (bx - ax) / L, tz: (bz - az) / L };
}
/** 某一排上离 x 最近的那一点，沿路有多远 */
function arcNear(x: number, back: boolean) {
  let best = -1;
  LANE.pts.forEach(([px, pz], i) => { if ((pz < 1) === back && (best < 0 || Math.abs(px - x) < Math.abs(LANE.pts[best][0] - x))) best = i; });
  return ARC[best];
}

// 每一站放哪：前一半在后排从左到右，后一半在前排从右到左，一排最多四站
const N = STEPS.length, BACK = Math.ceil(N / 2), GAP = 11;
if (N < 1 || N > 8) throw new Error('流程工坊的院子排得下 1 到 8 站（一排四站，两排）');
const SPOTS = STEPS.map((_, i) => {
  const back = i < BACK, n = back ? BACK : N - BACK, j = back ? i : i - BACK;
  return { x: (j - (n - 1) / 2) * GAP * (back ? 1 : -1), z: back ? -10.6 : 3.2, dir: back ? 1 : -1, back };
});
const DEPOT = arcNear(-22.5, true);
const STOPS = SPOTS.map((p) => arcNear(p.x, p.back));
const stopAt = (i: number) => (i < 0 ? DEPOT : STOPS[Math.min(i, N - 1)]);
// 自查：停靠点得沿着路一个比一个远，不然稿车会走回头路
if (![DEPOT, ...STOPS].every((s, i, a) => !i || s > a[i - 1])) throw new Error('流程工坊：停靠点没有沿路排好');

// ---------- 地面 ----------
H.printGround(({ g, ppu, X, Z, rnd: r, washes, torn, bandOf, drifts }: Ground) => {
  washes([C.ground, C.ground, C.groundDark, '#d3d0c6', C.ground]);
  // 错缝的石板：成片地印，不铺满
  for (let k = 0; k < 46; k++) {
    const cx = -54 + r() * 108, cz = -46 + r() * 76, a = (r() - 0.5) * 0.3, cols = 3 + Math.floor(r() * 4), rows = 2 + Math.floor(r() * 3);
    g.save(); g.translate(X(cx), Z(cz)); g.rotate(a);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (r() < 0.22) continue;
      g.fillStyle = P2.rgba(r() < 0.5 ? '#fbf5e6' : C.groundDark, 0.28 + r() * 0.22);
      g.beginPath(); g.roundRect((i + (j % 2) * 0.5) * 1.5 * ppu, j * 1.0 * ppu, 1.36 * ppu, 0.86 * ppu, 0.12 * ppu); g.fill();
    }
    g.restore();
  }
  // 门口到路上的一小段石板
  for (const p of SPOTS) {
    const z1 = laneAt(arcNear(p.x, p.back)).z;
    torn([[p.x - 1.5, p.z - 0.2], [p.x + 1.5, p.z - 0.2], [p.x + 1.9, z1], [p.x - 1.9, z1]], P2.rgba(C.lane, 0.9), 'rgba(255,250,236,0.55)');
  }
  // 路：外面一圈深一色的边，里面是发白的石板
  torn(bandOf(LANE.pts, 2.05), C.laneEdge, 'rgba(250,244,228,0.5)');
  torn(bandOf(LANE.pts, 1.7), C.lane, 'rgba(255,250,236,0.75)');
  g.strokeStyle = P2.rgba(C.laneEdge, 0.55); g.lineWidth = 0.05 * ppu; g.lineCap = 'round';
  for (let s = 1; s < ARC.at(-1)!; s += 1.15 + r() * 0.5) {          // 石板缝：横着的短线，长短不齐
    const p = laneAt(s), w = 0.7 + r() * 0.85, o = (r() - 0.5) * 0.9;
    g.beginPath(); g.moveTo(X(p.x - p.tz * (o - w)), Z(p.z + p.tx * (o - w))); g.lineTo(X(p.x - p.tz * (o + w)), Z(p.z + p.tx * (o + w))); g.stroke();
  }
  // 路上的箭头：流程往哪边走
  g.strokeStyle = P2.rgba(C.brick, 0.5); g.lineWidth = 0.2 * ppu; g.lineJoin = 'round';
  for (let s = DEPOT - 6; s < STOPS.at(-1)! + 14; s += 3.1) {
    if ([DEPOT, ...STOPS].some((q) => Math.abs(q - s) < 2.4)) continue;
    const p = laneAt(s), tip = [p.x + p.tx * 0.45, p.z + p.tz * 0.45];
    g.beginPath();
    for (const sd of [-1, 1]) { const bx = p.x - p.tx * 0.3 - p.tz * 0.62 * sd, bz = p.z - p.tz * 0.3 + p.tx * 0.62 * sd; (sd < 0 ? g.moveTo : g.lineTo).call(g, X(bx), Z(bz)); if (sd < 0) g.lineTo(X(tip[0]), Z(tip[1])); }
    g.stroke();
  }
  // 停靠位：路面上一圈虚线和这一站的号
  [DEPOT, ...STOPS].forEach((s, i) => {
    const p = laneAt(s);
    g.save(); g.translate(X(p.x), Z(p.z)); g.rotate(p.tx < 0 ? Math.atan2(-p.tz, -p.tx) : Math.atan2(p.tz, p.tx)); // 前排往左走：掉个头，字才不倒
    g.strokeStyle = P2.rgba(C.slate, 0.5); g.lineWidth = 0.09 * ppu; g.setLineDash([0.42 * ppu, 0.3 * ppu]);
    g.beginPath(); g.roundRect(-1.9 * ppu, -1.05 * ppu, 3.8 * ppu, 2.1 * ppu, 0.35 * ppu); g.stroke(); g.setLineDash([]);
    g.fillStyle = P2.rgba(C.slate, 0.42); g.font = `900 ${1.25 * ppu}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(i ? String(i) : '起', 0, 0.06 * ppu);
    g.restore();
  });
  drifts((x, y) => {                                                // 砂砾和石缝里的草，成片聚着
    const k = r();
    if (k < 0.6) { g.fillStyle = P2.rgba(k < 0.3 ? '#a89c86' : '#fbf5e6', 0.6); g.beginPath(); g.ellipse(x, y, 1.4 + r() * 1.6, 1 + r(), r() * 3, 0, 7); g.fill(); }
    else { g.strokeStyle = P2.rgba(k < 0.85 ? C.sage : C.sageDark, 0.65); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 4); g.stroke(); }
  });
});

// ---------- 印刷的小工具 ----------
const two = (c: string, k = 0.1): Paint => (P) => { P.gradient(P2.shade(c, k), P2.shade(c, -k), 0.5); P.felt(0.7); };
const shadeIn = (P: Print, c: string, a = 0.28) => P.innerShade(P2.shade(c, -0.55), { alpha: a, blurPx: 8 });
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
// 印字：画布是 y 朝上的，字要翻回来
const label = (g: G, txt: string, x: number, y: number, size: number, col: string, weight = 900) => { g.save(); g.translate(x, y); g.scale(size / 40, -size / 40); g.font = `${weight} 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(txt, 0, 2); g.restore(); };
const arch = (g: G, cx: number, y0: number, w: number, h: number) => { g.beginPath(); g.moveTo(cx - w / 2, y0); g.lineTo(cx - w / 2, y0 + h - w / 2); g.arc(cx, y0 + h - w / 2, w / 2, PI, 0, true); g.lineTo(cx + w / 2, y0); g.closePath(); g.fill(); };
const glowAt = ([pts, paint]: Piece, fn: (g: G) => void): Piece => [pts, (P) => { paint(P); P.glow((g) => { g.fillStyle = '#fff'; fn(g); }); }];

// 墙的三种料：砖只在墙角墙脚露出几块，木板一条一条，灰泥上几点斑
type Wall = 'brick' | 'board' | 'plaster';
type Emblem = 'letter' | 'clock' | 'cog';
type Dims = { w: number; d: number; wallH: number; roofH: number };
type Look = { wall: string; mat: Wall; base: string; door: string; roof: string[]; emblem?: Emblem; dims?: Partial<Dims>; wide?: boolean; plain?: boolean; awning?: boolean };

const WALL: Record<Wall, (P: Print, col: string) => void> = {
  brick: (P, col) => P.layer((g) => {
    const { box, r } = P, bh = box.h / 11, bw = bh * 2.3;
    for (let j = 0; j * bh < box.h; j++) for (let i = -1; i * bw < box.w; i++) {
      const x = box.x0 + (i + (j % 2) * 0.5) * bw, y = box.y0 + j * bh, edge = Math.min(x - box.x0, box.x1 - x - bw) / box.w;
      if (r() > (edge < 0.08 ? 0.9 : j < 3 ? 0.55 : 0.2)) continue;
      g.fillStyle = P2.shade(col, -0.1 + (r() - 0.5) * 0.24); g.beginPath(); g.roundRect(x + bw * 0.05, y + bh * 0.08, bw * 0.9, bh * 0.84, bh * 0.14); g.fill();
    }
  }, P2.shade(col, -0.1), { lip: 0.5, depth: 0.5 }),
  board: (P, col) => P.layer((g) => {
    const { box, r } = P, n = Math.round(box.w / 0.62), w = box.w / n;
    for (let i = 0; i < n; i++) { g.fillStyle = P2.shade(col, (r() - 0.5) * 0.16); g.fillRect(box.x0 + i * w + w * 0.05, box.y0 - 0.2, w * 0.9, box.h + 0.4); }
  }, col, { lip: 0.6, depth: 0.5 }),
  plaster: (P, col) => P.draw((g) => {
    const { box, r } = P;
    for (let i = 0; i < 16; i++) { g.fillStyle = P2.rgba(r() < 0.5 ? P2.shade(col, -0.2) : '#fffaf0', 0.4); g.beginPath(); g.ellipse(box.x0 + r() * box.w, box.y0 + r() * box.h, box.h * (0.02 + r() * 0.03), box.h * (0.014 + r() * 0.02), r() * 3, 0, 7); g.fill(); }
  }),
};
// 窗：深色的框，四格亮着的玻璃，一条窗台
const pane = (P: Print, x: number, y: number, w: number, h: number, frame: string) => {
  P.layer((g) => { g.fillStyle = frame; g.fillRect(x - w * 0.12, y - h * 0.1, w * 1.24, h * 1.2); g.fillRect(x - w * 0.2, y - h * 0.18, w * 1.4, h * 0.1); }, frame, { lip: 0.7 });
  P.draw((g) => { g.fillStyle = C.lamp; g.fillRect(x, y, w, h); g.fillStyle = P2.rgba('#fff6d8', 0.7); g.fillRect(x + w * 0.1, y + h * 0.52, w * 0.3, h * 0.36); g.fillStyle = frame; g.fillRect(x + w * 0.46, y, w * 0.08, h); g.fillRect(x, y + h * 0.46, w, h * 0.08); });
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
const LOOKS: Record<string, Look> = {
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
const housePaints = (L: Look): Record<'front' | 'gable' | 'roof', Paint> => ({
  front: (P) => {
    const { box } = P, cx = box.x0 + box.w / 2, dw = box.w * (L.wide ? 0.3 : 0.2), dh = box.h * (L.wide ? 0.66 : 0.58);
    two(L.wall, 0.08)(P); WALL[L.mat](P, L.wall);
    P.layer((g) => { g.fillStyle = L.base; g.fillRect(box.x0 - 0.1, box.y0 - 0.1, box.w + 0.2, box.h * 0.12 + 0.1); }, L.base, { lip: 0.7 });
    P.layer((g) => { g.fillStyle = P2.shade(L.door, -0.3); arch(g, cx, box.y0, dw * 1.26, dh + dw * 0.13); }, P2.shade(L.door, -0.3), { lip: 0.8 });
    P.layer((g) => { g.fillStyle = L.door; arch(g, cx, box.y0, dw, dh); }, L.door, { lip: 0.7 });
    P.draw((g) => {
      g.fillStyle = P2.rgba(P2.shade(L.door, -0.4), 0.7); for (const k of L.wide ? [-0.25, 0, 0.25] : [0]) g.fillRect(cx + dw * k - dw * 0.02, box.y0, dw * 0.04, dh * 0.86);
      g.fillStyle = C.ochre; g.beginPath(); g.arc(cx + dw * 0.3, box.y0 + dh * 0.42, box.h * 0.022, 0, 7); g.fill();
      if (L.emblem) EMBLEM[L.emblem](g, cx, box.y0 + box.h * 0.84, box.h * 0.085);
    });
    if (!L.plain) for (const sx of [-1, 1]) pane(P, cx + sx * box.w * 0.32 - box.w * 0.075, box.y0 + box.h * 0.36, box.w * 0.15, box.h * 0.3, P2.shade(L.base, -0.1));
    if (L.awning) P.layer((g) => {                                  // 报亭的条纹雨棚
      const y = box.y0 + box.h * 0.74, n = 9, w = box.w * 0.96 / n;
      for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? C.cream : C.red; g.beginPath(); g.roundRect(box.x0 + box.w * 0.02 + i * w, y, w * 1.02, box.h * 0.2, [w * 0.45, w * 0.45, 0, 0]); g.fill(); }
    }, C.red, { lip: 0.9, depth: 0.9 });
    shadeIn(P, L.wall);
  },
  gable: (P) => {
    const { box } = P; two(P2.shade(L.wall, -0.05), 0.08)(P); WALL[L.mat](P, L.wall);
    P.layer((g) => { g.fillStyle = L.base; g.fillRect(box.x0 - 0.1, box.y0 - 0.1, box.w + 0.2, box.h * 0.09 + 0.1); }, L.base, { lip: 0.7 });
    P.layer((g) => { g.fillStyle = P2.shade(L.base, -0.1); g.beginPath(); g.arc(box.x0 + box.w / 2, box.y0 + box.h * 0.62, box.w * 0.12, 0, 7); g.fill(); }, L.base, { lip: 0.7 });
    P.draw((g) => { g.fillStyle = C.lamp; g.beginPath(); g.arc(box.x0 + box.w / 2, box.y0 + box.h * 0.62, box.w * 0.08, 0, 7); g.fill(); });
    shadeIn(P, L.wall, 0.34);
  },
  roof: tiles(L.roof),
});
const taken: [x: number, z: number, r: number][] = []; // 已经占了的地方 [x, z, 半径]：摆东西的时候互相让开
const mark = (x: number, z: number, r: number) => taken.push([x, z, r]);
const free = (x: number, z: number, r = 0.8) => LANE.dist(x, z) > 2.1 + r * 0.6 && taken.every(([a, b, q]) => Math.hypot(a - x, b - z) > q + r);
function house(kind: string, x: number, z: number, yaw: number, s: number) {
  const L = LOOKS[kind] ?? LOOKS.town, dims = { w: 6, d: 4.2, wallH: 3.4, roofH: 1.5, ...L.dims };
  const node = boxFold({ ...dims, paper: H.paper, seed: s, paints: housePaints(L), print: H.cardOpts(x, z) });
  const h: Hinge = H.popup(null, null, { node, height: dims.wallH + dims.roofH, x, z, yaw });
  H.glowing(h.group); mark(x, z - dims.d / 2, dims.w * 0.62);
  return { h, node, dims };
}
// 立在屋脊上的东西（招牌、烟囱）：跟着屋顶一起折
const onRidge = (node: Object3D, [pts, paint]: Piece, x: number, s: number): Object3D => { const m = makeCard(pts, { paint, paper: H.paper, thickness: 0.08, edgeWidth: 0.06, pxPerUnit: 48, seed: s, back: 'mirror' }); m.position.set(x, 0, 0); node.userData.ridge.add(m); return m; };
// 招牌：米色的板，红圈里是第几步，后面是这一步的名字
const signboard = (n: number, name: string) => { const w = 1.5 + [...name].length * 1.02; return piece((g, ink) => {
  g.fillStyle = ink(C.slateDark); D.rect(g, -w / 2 + 0.3, 0, 0.16, 0.5); D.rect(g, w / 2 - 0.46, 0, 0.16, 0.5);
  g.fillStyle = ink(C.ink); D.rect(g, -w / 2, 0.3, w, 1.42, 0.1);
  g.fillStyle = ink(C.cream); D.rect(g, -w / 2 + 0.09, 0.39, w - 0.18, 1.24, 0.06);
  g.fillStyle = ink(C.red); D.ell(g, -w / 2 + 0.78, 1.01, 0.46, 0.46);
  label(g, String(n), -w / 2 + 0.78, 1.01, 0.66, ink(C.cream, 'print'));
  label(g, name, 0.6, 1.01, 0.92, ink(C.ink, 'print'));
}, w + 0.3, 1.9, `sign ${name}`); };
const chimney = () => piece((g, ink) => {
  g.fillStyle = ink(C.brickDark); D.rect(g, -0.42, 0, 0.84, 1.9); g.fillStyle = ink(C.slateDark); D.rect(g, -0.54, 1.72, 1.08, 0.3, 0.05);
  g.fillStyle = ink(C.brick, 'print'); for (const [x, y] of [[-0.3, 0.3], [0.05, 0.3], [-0.14, 0.72], [0.2, 0.72], [-0.3, 1.14], [0.05, 1.14]]) D.rect(g, x, y, 0.28, 0.2, 0.03);
}, 1.3, 2.1, 'chimney');

// ---------- 这个院子里的片：每种一个函数，返回 [轮廓, 印刷] ----------
const K = {
  tree: (s = seed(), h = 8) => piece((g, ink) => {
    const r = P2.rng(s);
    g.fillStyle = ink(C.bark); P2.fillLimb(g, 0, 0, 0.15, h * 0.25, 0, h * 0.52, 0.85, 0.5);
    P2.fillLimb(g, 0, h * 0.34, -0.9, h * 0.45, -1.5, h * 0.56, 0.4, 0.22); P2.fillLimb(g, 0, h * 0.38, 0.8, h * 0.48, 1.4, h * 0.6, 0.4, 0.22);
    for (const [x, fy, rx, ry, c] of [[0, 0.66, 2.5, 1.9, C.sageDark], [-1.6, 0.58, 1.6, 1.3, C.sage], [1.6, 0.6, 1.7, 1.35, C.sage], [-0.8, 0.82, 1.6, 1.2, C.sageLight], [0.9, 0.84, 1.5, 1.15, C.sage]] as const) { g.fillStyle = ink(c); D.ell(g, x + (r() - 0.5) * 0.3, h * fy, rx, ry); }
    for (let i = 0; i < 18; i++) {                                 // 肥叶子：浅绿和土黄，角度错开
      const a = r() * PI * 2, q = Math.sqrt(r()), k = r();
      g.fillStyle = ink(k < 0.55 ? C.sageLight : k < 0.8 ? C.ochre : C.sageDark); P2.fillLeaf(g, Math.cos(a) * q * 2.5, h * 0.7 + Math.sin(a) * q * 1.6, 0.62 + r() * 0.2, r() * PI, 0.42);
    }
    g.fillStyle = ink(C.cream, 'print'); for (let i = 0; i < 9; i++) { const a = r() * PI * 2, q = Math.sqrt(r()); D.ell(g, Math.cos(a) * q * 2.4, h * 0.7 + Math.sin(a) * q * 1.5, 0.09, 0.09); }
    g.fillStyle = ink(P2.shade(C.bark, -0.3), 'print'); D.rect(g, -0.1, 0.5, 0.08, h * 0.2, 0.03);
  }, 7.6, h + 1.4, 'plane tree'),
  poplar: (s = seed(), h = 9.6) => piece((g, ink) => {
    const r = P2.rng(s);
    g.fillStyle = ink(C.bark); D.rect(g, -0.2, 0, 0.4, h * 0.4, 0.08);
    g.fillStyle = ink(C.sageDark); D.ell(g, 0, h * 0.56, 1.25, h * 0.36); g.fillStyle = ink(C.sage); D.ell(g, -0.2, h * 0.5, 0.95, h * 0.26); g.fillStyle = ink(C.sageLight); D.ell(g, 0.15, h * 0.72, 0.7, h * 0.16);
    g.fillStyle = ink(C.sageDark, 'print'); for (let i = 0; i < 14; i++) D.ell(g, (r() - 0.5) * 1.5, h * (0.3 + r() * 0.52), 0.07, 0.22, (r() - 0.5) * 0.6);
  }, 2.9, h + 0.4, 'poplar'),
  shrub: (s = seed(), flower = C.cream) => piece((g, ink) => {
    const r = P2.rng(s);
    g.fillStyle = ink(C.sageDark); D.ell(g, 0, 0.7, 1.6, 0.98); g.fillStyle = ink(C.sage); D.ell(g, -0.75, 0.55, 0.95, 0.72); D.ell(g, 0.8, 0.58, 1.0, 0.74);
    g.fillStyle = ink(C.sageLight); D.ell(g, 0.1, 1.02, 0.9, 0.55);
    for (let i = 0; i < 7; i++) { const x = (r() - 0.5) * 2.6, y = 0.42 + r() * 0.95; g.fillStyle = ink(flower, 'print'); for (let k = 0; k < 5; k++) D.ell(g, x + Math.cos(k * 1.26) * 0.12, y + Math.sin(k * 1.26) * 0.12, 0.085, 0.085); g.fillStyle = ink(C.ochre, 'print'); D.ell(g, x, y, 0.06, 0.06); }
  }, 3.6, 1.9, 'shrub'),
  hedge: (s = seed(), w = 5) => piece((g, ink) => {
    const r = P2.rng(s);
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
  tub: (s = seed()) => piece((g, ink) => {
    const r = P2.rng(s);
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
    P2.fillLimb(g, -0.3, 0.14, -0.74, 0.1, -0.7, 0.62, 0.15, 0.1);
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
    g.fillStyle = ink(P2.shade(coat, -0.2)); D.rect(g, -0.68, 0.95, 0.3, 1.0, 0.15); D.rect(g, 0.38, 0.95, 0.3, 1.0, 0.15);
    g.fillStyle = ink(coat); D.rect(g, -0.5, 0.7, 1.0, 1.4, 0.3);
    g.fillStyle = ink(trim); D.rect(g, -0.5, 1.02, 1.0, 0.14); D.poly(g, [[-0.26, 2.1], [0.26, 2.1], [0, 1.72]]);
    g.fillStyle = ink(C.skin); D.ell(g, 0, 2.56, 0.5, 0.5);
    g.fillStyle = ink(C.ink, 'print'); D.ell(g, -0.17, 2.54, 0.055, 0.07); D.ell(g, 0.17, 2.54, 0.055, 0.07); D.rect(g, -0.09, 2.3, 0.18, 0.04, 0.02);
    if (hat) { g.fillStyle = ink(hat); D.rect(g, -0.5, 2.82, 1.0, 0.36, 0.18); D.rect(g, -0.1, 2.78, 0.82, 0.12, 0.05); } else { g.fillStyle = ink(hair); D.ell(g, 0, 2.9, 0.48, 0.22); }
    if (extra) extra(g, ink);
  }, 2.6, 3.4, 'person'),
  // 远处的一排街屋：只是个剪影，镜头会把它虚掉
  street: (s = seed()) => piece((g, ink) => {
    const r = P2.rng(s); let x = -6.4;
    for (let i = 0; i < 4; i++) {
      const w = 2.7 + r() * 1.1, h = 4.6 + r() * 2.2, wall = [C.plaster, C.brickLight, C.kraftLight, '#d9cdb4'][Math.floor(r() * 4)], roof = r() < 0.5 ? C.brick : C.slate;
      g.fillStyle = ink(wall); D.rect(g, x, 0, w, h); g.fillStyle = ink(roof); D.poly(g, [[x - 0.2, h], [x + w + 0.2, h], [x + w * 0.5, h + 1.5 + r() * 0.5]]);
      if (r() < 0.6) { g.fillStyle = ink(C.brickDark); D.rect(g, x + w * 0.66, h + 0.3, 0.44, 1.5); }
      g.fillStyle = ink(C.slate, 'print'); for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) D.rect(g, x + w * (0.2 + k * 0.4), h * (0.34 + j * 0.3), w * 0.2, h * 0.16);
      g.fillStyle = ink(P2.shade(wall, -0.35), 'print'); D.rect(g, x + w * 0.38, 0, w * 0.24, h * 0.22);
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

// ---------- 搭院子 ----------
type Placing = { r?: number; scale?: number; sway?: number; cross?: boolean };
const stateful = new Set<Hinge>(); // 跟着流程状态开合的折页；别的都是布景，跟着整页一起立
const put = (pc: Piece, x: number, z: number, o: Placing = {}): Hinge => { mark(x, z, o.r ?? 0.8); return H.popup(...pc, { x, z, ...o }); };
const flap = (pc: Piece, x: number, z: number, o: Placing = {}) => { const h: Hinge = H.popup(...pc, { x, z, ...o }); h.group.visible = false; stateful.add(h); return h; };
const smokers: Object3D[] = [];

// 每一站：屋、屋脊上的招牌、四块状态牌，还有这一行当的两三样东西
const PROPS: Record<string, (x: number, z: number) => void> = {
  mail: (x, z) => { put(K.mailbox(), x + 2.2, z + 1.0); put(K.sack(), x - 2.3, z + 0.9, { scale: 0.95 }); put(K.sack(), x - 3.1, z + 1.3, { scale: 0.8 }); put(K.person({ coat: C.slate, trim: C.red, hat: C.slateDark, extra: (g, ink) => { g.fillStyle = ink(C.kraft); D.rect(g, 0.36, 0.86, 0.6, 0.7, 0.1); g.fillStyle = ink(C.cream, 'print'); D.rect(g, 0.46, 1.3, 0.4, 0.12); } }), x - 1.5, z + 1.5); },
  proof: (x, z) => { put(K.line(), x - 3.3, z + 0.9, { scale: 0.85, sway: 0.25 }); put(K.board(), x + 2.6, z + 0.8, { scale: 0.8 }); put(K.person({ coat: C.news, trim: C.slate, extra: (g, ink) => { g.fillStyle = ink(C.cream); D.rect(g, -1.06, 1.2, 0.56, 0.74, 0.03); g.fillStyle = ink(C.red, 'print'); D.rect(g, -0.98, 1.66, 0.34, 0.06); g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.98, 1.5, 0.4, 0.04); D.rect(g, -0.98, 1.38, 0.3, 0.04); } }), x + 1.5, z + 1.6); },
  type: (x, z) => { put(K.typecase(), x - 2.5, z + 0.8, { scale: 0.9 }); put(K.typecase(), x + 2.5, z + 0.7, { scale: 0.74 }); put(K.crate(), x + 3.6, z + 1.5, { scale: 0.8 }); put(K.person({ coat: C.kraftDark, trim: C.cream, hat: C.slate }), x - 1.3, z + 1.6); },
  desk: (x, z) => { put(K.desk(), x - 2.5, z + 1.1, { scale: 0.92 }); put(K.tub(), x + 2.4, z + 0.8); put(K.person({ coat: C.tealDark, trim: C.ochre, hair: C.grey, extra: (g, ink) => { g.fillStyle = ink(C.red); D.rect(g, 0.62, 1.5, 0.12, 0.7, 0.05); } }), x - 0.9, z + 1.7); },
  press: (x, z) => { put(K.rolls(), x - 3.1, z + 1.0); put(K.barrel(), x + 3.0, z + 0.8); put(K.barrel(), x + 3.9, z + 1.3, { scale: 0.85 }); put(K.person({ coat: C.slateLight, trim: C.ink, hat: C.brick }), x + 1.9, z + 1.7); },
  bind: (x, z) => { put(K.bundle(5), x - 2.4, z + 0.9); put(K.bundle(3), x - 3.3, z + 1.4, { scale: 0.9 }); put(K.crate(), x + 2.5, z + 0.8); put(K.bundle(2), x + 2.6, z + 1.7, { scale: 0.85 }); },
  stand: (x, z) => { put(K.rack(), x - 2.6, z + 0.9); put(K.bike(), x + 2.9, z + 1.1, { scale: 0.92 }); put(K.person({ coat: C.brick, trim: C.cream, hat: C.kraftDark, extra: (g, ink) => { g.fillStyle = ink(C.news); D.rect(g, 0.5, 1.5, 0.64, 0.8, 0.03); g.fillStyle = ink(C.red, 'print'); D.rect(g, 0.56, 2.1, 0.5, 0.09); g.fillStyle = ink(C.ink, 'print'); D.rect(g, 0.56, 1.9, 0.5, 0.04); D.rect(g, 0.56, 1.76, 0.36, 0.04); } }), x - 1.2, z + 1.5); },
};
const STATIONS = STEPS.map((step, i) => {
  const p = SPOTS[i], b = house(step.kind, p.x, p.z, (rnd() - 0.5) * 0.12, 100 + i * 7), stop = laneAt(STOPS[i]), after = laneAt(STOPS[i] + 3.5);
  onRidge(b.node, signboard(i + 1, step.name), 0, 300 + i);
  if (step.kind === 'press') smokers.push(onRidge(b.node, chimney(), -2.5, 340));
  (PROPS[step.kind] ?? PROPS.bind)(p.x, p.z);
  stateful.add(b.h);
  return {
    house: b.h,
    flag: flap(K.flag(), p.x + b.dims.w / 2 + 0.7, p.z + 0.5, { sway: 0.5 }),
    tick: flap(K.tick(), p.x + b.dims.w / 2 + 0.7, p.z + 0.9), // 和开工旗同一个屋角：两样不会同时立着，也不会叠到对面那排的招牌上
    gate: flap(K.gate(), after.x, after.z, { cross: true }),
    pin: flap(K.pin(), stop.x - 2.6 * p.dir, stop.z - 1.9),
  };
});

// 布景：起点的车棚、远处的街、两排之间的矮东西、镜头底边的大树
{
  house('shed', -25.2, -10.6, 0.1, 61);
  put(K.crate(), -21.4, -9.6, { scale: 0.9 }); put(K.bundle(3), -28.6, -9.2, { scale: 0.9 });
  const trees = [K.tree(11, 8), K.tree(23, 7.4), K.tree(37, 8.4)].map(([pts, paint]) => [pts, H.printed(pts, paint, { cross: true })]);
  const treeAt = (i: number, x: number, z: number, scale = 1): Hinge => { mark(x, z, 1.2); return H.popup(trees[i % 3][0], null, { materials: trees[i % 3][1], x, z, cross: true, sway: 0.6, scale }); };
  // 后排屋与屋之间：树退到屋后面，树冠从屋顶上露出来；门口线上摆一丛花
  SPOTS.filter((p) => p.back).forEach((p, i, a) => {
    const x = p.x + GAP / 2;
    treeAt(i, x, -15.2, 0.95 + (i % 2) * 0.08);
    if (i < a.length - 1) { put(K.shrub(seed(), i % 2 ? C.cream : C.ochre), x + 0.2, -10.2, { scale: 0.8 }); }
  });
  treeAt(2, -29.5, -14, 1.0); put(K.poplar(), 26.5, -9.6, { cross: true, sway: 0.5 }); put(K.shrub(seed(), C.cream), 23.6, -9.4); put(K.poplar(), -30.5, -9, { cross: true, sway: 0.5, scale: 0.9 });
  // 远处：一排街屋的剪影、杨树和灌木
  [[-33, -24, 31], [-17, -22.5, 32], [-1, -24.5, 33], [15, -22.5, 34], [31, -24, 35]].forEach(([x, z, s]) => put(K.street(s), x, z, { scale: 1.12, r: 6 }));
  [[-25, -19.6], [-9, -19], [7, -19.8], [23, -19], [36, -17]].forEach(([x, z], i) => (i % 2 ? treeAt(i, x, z, 1.1) : put(K.poplar(), x, z, { cross: true, sway: 0.5, scale: 1.1 })));
  [[-16, -18.6], [0.5, -18.2], [15.5, -18.4], [30, -19.5], [-34, -18]].forEach(([x, z], i) => put(K.shrub(seed(), i % 2 ? C.cream : C.ochre), x, z, { scale: 1.2 }));
  // 两排之间：只放矮的，而且只放在前排屋与屋的空当里，不然会被屋顶挡住
  const front = SPOTS.filter((p) => !p.back).map((p) => p.x).sort((a, b) => a - b);
  front.slice(0, -1).forEach((x0, i) => {
    const x = (x0 + front[i + 1]) / 2;
    put(K.hedge(seed(), 4), x, -2.5, { scale: 0.9 }); H.glowing(put(K.lamp(), x - 0.2, -0.6, { scale: 0.84 }).group);
    put(i % 2 ? K.bench() : K.tub(), x + 0.1, 1.0, { scale: 0.85 }); put(i % 2 ? K.crate() : K.bundle(3), x + 0.5, 2.9, { scale: 0.78 });
  });
  const xl = front[0] - 6.2, xr = front.at(-1)! + 6.6;
  put(K.hedge(seed(), 5), xl - 1.6, -2.3); put(K.bench(), xl - 0.6, 0.2, { scale: 0.9 }); put(K.tub(), xl + 1.6, 1.4, { scale: 0.85 }); put(K.cat(), xl - 2.4, 1.6, { scale: 0.9 }); H.glowing(put(K.lamp(), xl + 1.9, -0.8, { scale: 0.84 }).group);
  put(K.mailbox(), xl - 1.2, 3.6); put(K.shrub(seed(), C.ochre), xl - 4.6, 2.4); put(K.hedge(seed(), 4), xl - 6.8, -0.6, { scale: 0.9 });
  put(K.hedge(seed(), 4), xr - 0.6, -1.9, { scale: 0.9 }); put(K.tub(), xr + 1.4, 1.6, { scale: 0.9 }); H.glowing(put(K.lamp(), xr + 0.6, -0.2, { scale: 0.84 }).group); put(K.bundle(4), xr - 0.2, 2.9, { scale: 0.8 });
  for (const [x, z, f] of [[xl + 0.4, 2.9, 1], [xl + 1.1, 3.4, -1], [xr + 1.0, -3.3, 1], [-18.5, 10.6, 1], [6.4, 10.9, -1], [7.2, 10.5, 1]]) if (free(x, z, 0.3)) put(K.pigeon(f), x, z, { r: 0.3 });
  // 镜头底边：大的、会被虚掉的
  treeAt(0, -21, 15.6, 1.5); treeAt(2, 18.5, 16.2, 1.6); treeAt(1, 31, 12.5, 1.4); treeAt(2, -34, 12, 1.35);
  put(K.shrub(seed(), C.cream), -9.5, 13.6, { scale: 1.5 }); put(K.shrub(seed(), C.ochre), 8.5, 14.2, { scale: 1.4 }); put(K.bundle(4), -2.5, 12.6, { scale: 1.2 }); put(K.hedge(seed(), 6), 27, 15.5, { scale: 1.3 }); put(K.hedge(seed(), 6), -29, 16.5, { scale: 1.3 });
}
const scenery: Hinge[] = H.hinges.filter((h: Hinge) => !stateful.has(h));

// 稿车：十来张卡拼的小模型，车头朝 +x
function buildCart() {
  const { THREE } = H, cart = new THREE.Group(), body = new THREE.Group(); cart.add(body);
  const card = ([pts, paint]: Piece, s: number, { x = 0, y = 0, z = 0, rx = 0, ry = 0, parent = body } = {}) => {
    const m = makeCard(pts, { paint, paper: H.paper, thickness: 0.06, edgeWidth: 0.05, pxPerUnit: 56, seed: s, back: 'mirror', folds: [], contact: { amount: 0, height: 0.4 } });
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0); parent.add(m); return m;
  };
  const side = piece((g, ink) => {
    g.fillStyle = ink(C.tealDark); D.rect(g, -1.25, 0, 2.5, 0.16, 0.04); g.fillStyle = ink(C.teal); D.rect(g, -1.25, 0.1, 2.5, 0.86, 0.08);
    g.fillStyle = ink(C.cream); D.rect(g, -1.15, 0.56, 2.3, 0.16); g.fillStyle = ink(C.tealDark); D.poly(g, [[-1.25, 0.7], [-1.25, 0.94], [-1.86, 1.42], [-1.98, 1.26]]);
    g.fillStyle = ink(C.red); D.ell(g, 0.62, 0.52, 0.3, 0.3); label(g, '稿', 0.62, 0.52, 0.36, ink(C.cream, 'print'));
  }, 4.2, 1.5, 'cart side');
  const end = piece((g, ink) => { g.fillStyle = ink(C.tealDark); D.rect(g, -0.62, 0, 1.24, 0.96, 0.06); g.fillStyle = ink(C.teal); D.rect(g, -0.5, 0.12, 1.0, 0.72, 0.05); g.fillStyle = ink(C.cream, 'print'); D.rect(g, -0.44, 0.56, 0.88, 0.14); }, 1.3, 1.0, 'cart end');
  const deck: Piece = [P2.shape.rect(2.5, 1.3), (P) => { two(C.kraft, 0.06)(P); WALL.board(P, C.kraft); }];
  const wheel = piece((g, ink) => {
    g.fillStyle = ink(C.ink); D.ell(g, 0, 0.56, 0.56, 0.56); g.fillStyle = ink(C.kraftLight, 'print'); D.ell(g, 0, 0.56, 0.4, 0.4);
    g.fillStyle = ink(C.ink, 'print'); for (let k = 0; k < 3; k++) { g.save(); g.translate(0, 0.56); g.rotate(k * PI / 3); g.fillRect(-0.4, -0.04, 0.8, 0.08); g.restore(); }
    g.fillStyle = ink(C.red, 'print'); D.ell(g, 0, 0.56, 0.12, 0.12);
  }, 1.2, 1.16, 'cart wheel');
  const loadSide = (w: number) => piece((g, ink) => {
    g.fillStyle = ink(C.news); D.rect(g, -w / 2, 0, w, 0.72, 0.03); g.fillStyle = ink('#d9cdb2', 'print'); for (let k = 1; k < 6; k++) D.rect(g, -w / 2, k * 0.12 - 0.01, w, 0.025);
    g.fillStyle = ink(C.ink, 'print'); D.rect(g, -0.05, 0, 0.1, 0.72);
  }, w + 0.1, 0.76, 'load side');
  const loadTop: Piece = [P2.shape.rect(1.5, 0.94), (P) => {
    const { box } = P; two(C.news, 0.04)(P);
    P.draw((g) => { g.fillStyle = C.red; g.fillRect(box.x0 + 0.12, box.y0 + box.h - 0.3, box.w - 0.24, 0.18); g.fillStyle = P2.rgba(C.ink, 0.75); for (let k = 0; k < 4; k++) g.fillRect(box.x0 + 0.12, box.y0 + 0.1 + k * 0.12, box.w * (k % 2 ? 0.5 : 0.76), 0.045); g.fillRect(box.x0 + box.w / 2 - 0.05, box.y0, 0.1, box.h); });
  }];
  const pennant = piece((g, ink) => { g.fillStyle = ink(C.slateDark); D.rect(g, -0.06, 0, 0.12, 1.9, 0.03); g.fillStyle = ink(C.red); D.poly(g, [[0.04, 1.86], [0.9, 1.6], [0.04, 1.34]]); }, 2.0, 2.0, 'cart pennant');
  const Y = 0.5; // 车厢底离地：轮子露出半个
  card(side, 401, { y: Y, z: 0.65 }); card(side, 402, { y: Y, z: -0.65 });
  card(end, 403, { x: 1.25, y: Y, ry: PI / 2 }); card(end, 404, { x: -1.25, y: Y, ry: -PI / 2 });
  card(deck, 405, { y: Y + 0.9, z: 0.65, rx: -PI / 2 });
  card(loadSide(1.5), 406, { x: 0.2, y: Y + 0.93, z: 0.47 }); card(loadSide(1.5), 407, { x: 0.2, y: Y + 0.93, z: -0.47, ry: PI });
  card(loadSide(0.94), 408, { x: 0.95, y: Y + 0.93, ry: PI / 2 }); card(loadSide(0.94), 409, { x: -0.55, y: Y + 0.93, ry: -PI / 2 });
  card(loadTop, 410, { x: 0.2, y: Y + 0.93 + 0.72, z: 0.47, rx: -PI / 2 });
  card(pennant, 411, { x: -0.95, y: Y + 0.9 }); card(pennant, 412, { x: -0.95, y: Y + 0.9, ry: PI / 2 });
  const wheels = [0.78, -0.78].map((z, i) => { const axle = new THREE.Group(); axle.position.set(0.1, 0.56, z); card(wheel, 413 + i, { y: -0.56, parent: axle }); body.add(axle); return axle; });
  cart.userData = { body, wheels };
  return cart;
}
const CART = buildCart();

// ---------- 活物 ----------
const life = createLife({ scene: H.scene, camera: H.camera, heroHeight: H.heroHeight, seed: 23, wind: [0.95, 0.3] });
life.fallers({ count: 34, cut: 'leaf', colors: [C.sageLight, C.ochre, C.cream, C.news], size: [0.08, 0.15], fall: [0.22, 0.5], sway: 0.9, wind: 1.6, land: 5 });
if (smokers.length) life.puffs({ at: smokers.map((m) => ({ object: m, offset: [0, 2.1, 0] })), perEmitter: 2, life: 2.6, rise: 0.32, size: [0.16, 0.3], colors: ['#d9d6cc', '#c4c1b6'] });
life.cloudShadows({ count: 3 });
life.reset(H.target);
H.onStep((_t: number, dt: number) => life.update(dt, H.target));

// ---------- qi3d：状态对到纸片上 ----------
/** 一张跟着状态开合的折页。合上以后藏起来（平躺的纸片也看得见）；keep 的留在纸面上 */
function Flap({ handle, open, keep = false }: { handle: Hinge; open: boolean; keep?: boolean }) {
  const stage = useFlow((s) => s.stage), epoch = useFlow((s) => s.epoch);
  const want = stage !== 'flat' && open;
  useEffect(() => {
    if (want) handle.group.visible = true;
    // 整页立起来的那一阵按远近错开，之后说开就开
    if (!!handle.open !== want) H.fold(handle, want, want && stage === 'rising' ? 0.1 + handle.order * 0.09 + handle.jit : 0);
  }, [want, epoch]);
  useFrame(() => { if (!keep && !want && handle.group.visible && handle.p < 0.02) handle.group.visible = false; });
  return null;
}

function Station({ index }: { index: number }) {
  const part = STATIONS[index], id = STEPS[index].id;
  const mode = useFlow((s) => s.flow.steps[index].mode);
  const state = useFlow((s) => stepState(s.flow, index));
  const selected = useFlow((s) => s.selected === id);
  const [hover, setHover] = useState(false);
  useCursor(hover);
  const on = mode !== 'skip';
  return (
    <>
      <primitive
        object={part.house.group}
        onClick={(e) => { e.stopPropagation(); select(selected ? null : id); }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); }}
        onPointerOut={() => setHover(false)}
      />
      <Flap handle={part.house} open={on} keep />
      <Flap handle={part.flag} open={on && (state === 'active' || state === 'waiting')} />
      <Flap handle={part.tick} open={on && state === 'done'} />
      <Flap handle={part.gate} open={mode === 'gate' && state !== 'done'} />
      <Flap handle={part.pin} open={selected} />
    </>
  );
}

const ease = (k: number) => k * k * (3 - 2 * k);
/** 稿车：流程说它在哪两站之间、走了几成，这里把它摆到路上，车头朝着走的方向，车轮跟着转 */
function Cart() {
  const [m] = useState(() => ({ s: DEPOT, dir: 1, yaw: 0 }));
  useFrame((_, dt) => {
    const { flow } = useFlow.getState();
    const a = stopAt(flow.from), b = flow.phase === 'travel' ? stopAt(flow.at) : a;
    const ideal = a + (b - a) * ease(progress(flow)), before = m.s;
    m.s += (ideal - m.s) * (1 - Math.exp(-dt * 8)); // 追着应该在的位置走：重置、打回都是顺着路滑回去，不会跳
    if (Math.abs(ideal - m.s) > 0.05) m.dir = Math.sign(ideal - m.s);
    const p = laneAt(m.s), want = Math.atan2(-p.tz * m.dir, p.tx * m.dir);
    m.yaw += Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * (1 - Math.exp(-dt * 7));
    CART.position.set(p.x, 0, p.z); CART.rotation.y = m.yaw;
    for (const w of CART.userData.wheels) w.rotation.z -= (m.s - before) * m.dir / 0.56;
    FOCUS[2] += (p.z * 0.35 - 2 - FOCUS[2]) * (1 - Math.exp(-dt * 1.5)); // 镜头的清晰带跟着稿车在两排之间挪
  });
  return <primitive object={CART} />;
}

const App = () => (
  <>
    {STEPS.map((step, i) => <Station key={step.id} index={i} />)}
    <Cart />
  </>
);

// ---------- 开场 ----------
// 台架遇到比 16:9 窄的窗口是裁掉两边；这里七站都得看得见，所以改成把镜头拉远。0.9 = 16:10 相对 16:9 的宽度
const fit = () => { if (!H.flags.TEST) H.view.dist = 66 * Math.max(1, 0.9 / H.frame.wide); };
fit();
H.start();
addEventListener('resize', fit); // 排在台架自己的 resize 之后，那时 H.frame 已经是新的
const stage = new H.THREE.Group();
H.scene.add(stage);
const root = createRoot(stage, { camera: H.camera, onPointerMissed: () => select(null) });
root.state.canvas = H.renderer.domElement; // useCursor 把光标设在这张画布上
root.state.events.connect(H.renderer.domElement);
root.render(<App />);
// 流程的钟就是台架的钟。flush：这一步里改了的状态当场落到纸片上，不等下一个微任务，逐帧重放才对得上
H.onStep((_t: number, dt: number) => { act(tick, dt); flush(); root.state.advance(dt); });
H.cue(0.4, () => { useFlow.setState({ stage: 'rising' }); for (const h of scenery) H.fold(h, true, 0.1 + h.order * 0.09 + h.jit); });
H.cue(3.6, () => useFlow.setState({ stage: 'up' }));
H.onRestart(() => { fit(); life.reset(H.target); useFlow.setState((s) => ({ stage: 'flat', epoch: s.epoch + 1, flow: reset(s.flow) })); });
Object.assign(window, { __flow: Object.assign(useFlow, { H, STATIONS, CART }) }); // 调试入口：window.__flow.getState()

// ---------- 页面上的纸条 ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const STATE: Record<StepState, string> = { pending: '没到', next: '在路上', active: '在办', waiting: '等放行', done: '做完', skipped: '跳过' };
const NOTE: Record<Mode, string> = { auto: '做完自己往下走', gate: '做完停下，等你放行或打回', skip: '这一轮不停靠' };
const say = (text: string) => { $('notice').textContent = text; };

// 纸声：台架每次翻折都从这里出声，关掉就是不转给它
let sound = true;
const flapSound = H.recordFlap;
H.recordFlap = (ev: unknown) => { if (sound) flapSound(ev); };
$('sound').addEventListener('click', () => { sound = !sound; $('sound').setAttribute('aria-pressed', String(sound)); });

$('run').addEventListener('click', () => act(start));
$('pause').addEventListener('click', () => act(pause));
$('once').addEventListener('click', () => act(stepOnce));
$('approve').addEventListener('click', () => act(approve));
$('reject').addEventListener('click', () => act(reject));
$('reset').addEventListener('click', () => act(reset));
$('close').addEventListener('click', () => select(null));
addEventListener('keydown', (e) => { if (e.key === 'Escape') select(null); });

const stepButtons = STEPS.map((step, i) => {
  const li = document.createElement('li'), b = document.createElement('button');
  b.type = 'button';
  b.innerHTML = '<span class="n"></span><b></b><small></small>';
  b.querySelector('.n')!.textContent = String(i + 1);
  b.querySelector('b')!.textContent = step.name;
  b.addEventListener('click', () => select(useFlow.getState().selected === step.id ? null : step.id));
  li.append(b); $('steps').append(li);
  return b;
});
const modeButtons = MODES.map((mode) => {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = mode.name;
  b.addEventListener('click', () => { const { selected } = useFlow.getState(); if (selected) act(setMode, selected, mode.id); });
  $('step-mode').append(b);
  return b;
});

let shown = '', saved = JSON.stringify(modesOf(useFlow.getState().flow));
function sync({ flow, selected }: FlowStore) {
  $('status').style.setProperty('--p', progress(flow).toFixed(3));
  const modes = JSON.stringify(modesOf(flow));
  const key = [flow.status, flow.at, flow.phase, flow.once, flow.rejected, selected, modes, flow.marks.join()].join('|');
  if (key === shown) return; // 跑着的时候每帧都会来，画面上的字没变就不动 DOM
  shown = key;
  if (modes !== saved) {
    saved = modes;
    try { localStorage.setItem(KEY, modes); say(''); } catch { say('没存上：浏览器不让写本地存储，刷新后每一步的设置会回到默认'); }
  }
  const { status } = flow;
  $('status').textContent = describe(flow);
  $('run').textContent = status === 'paused' ? '继续' : status === 'done' ? '再来一轮' : '运行';
  $<HTMLButtonElement>('run').disabled = status === 'running' || status === 'waiting';
  $<HTMLButtonElement>('pause').disabled = status !== 'running';
  $<HTMLButtonElement>('once').disabled = status === 'waiting';
  $<HTMLButtonElement>('approve').disabled = $<HTMLButtonElement>('reject').disabled = status !== 'waiting';
  $('reject').textContent = status === 'waiting' ? `打回到「${flow.steps[backOf(flow, flow.at)].name}」` : '打回';
  $<HTMLButtonElement>('reset').disabled = status === 'idle';
  flow.steps.forEach((step, i) => {
    const b = stepButtons[i], state = stepState(flow, i);
    b.dataset.state = state; b.toggleAttribute('data-skip', step.mode === 'skip');
    b.setAttribute('aria-pressed', String(selected === step.id));
    b.querySelector('small')!.textContent = step.mode === 'skip' ? STATE.skipped : STATE[state] + (step.mode === 'gate' && state !== 'done' && state !== 'waiting' ? ' · 关口' : '');
  });
  const index = flow.steps.findIndex((step) => step.id === selected), step = flow.steps[index];
  $('step').hidden = !step;
  if (step) {
    const lock = locked(flow, index);
    $('step-name').textContent = `${index + 1} ${step.name}`;
    $('step-note').textContent = lock ? '正在办这一步，办完才能改' : NOTE[step.mode];
    modeButtons.forEach((b, k) => { b.setAttribute('aria-pressed', String(MODES[k].id === step.mode)); b.disabled = lock; });
  }
}
useFlow.subscribe(sync);
sync(useFlow.getState());
