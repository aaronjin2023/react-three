// 平面矢量 ·「山间邮路」：层叠的山坡上六个站点，虚线是还没走的路；点相邻的站，邮车沿路开到山顶。
// 复刻自 Game-Anything 风格包 flat-vector 的示例场景（MIT）；山顶的塔和小旗是 Kenney 的 CC0 素材。
import type { Group } from 'three';
import { useRef, useState } from 'qi3d';
import { H, LivePaint, Paint, Stage, Target, W, rng, smooth, useImage, useNow, useRound, useStill, useTick } from '../host/index.ts';
import { line, oval, pointsOnCurve, rect, shape } from '../host/draw.ts';
import type { Box, G, Pack, Point } from '../host/index.ts';

const A = './assets/flat-vector/';
const P = { sky: '#fbf4da', surface: '#fff8e2', ink: '#163346', accent: '#3a6357', 'on-accent': '#fff7dc', danger: '#ad402c', success: '#387664', mid: '#5699ac', night: '#173449', ground: '#d0dfb3' };
const LAND = {
  mist: '#e8e6c8', ridge: '#b5c4a6', meadow: P.ground, field: '#e7d99d',
  shade: '#9eb785', fir: '#537664', leaf: '#7fa076', stone: '#b1ac8a',
  barn: '#a36550', wood: '#b79267', cream: P.surface,
};
const STOPS: Point[] = [[255, 344], [425, 229], [557, 338], [717, 169], [422, 429], [628, 237]];
const NAMES = ['磨坊', '榆树', '牧场', '山顶', '果园', '山脊'];
const DEPOT = 0, SUMMIT = 3; // 邮车从磨坊出发，送到山顶
const TRIP = 0.44; // 邮车开一段路的秒数
const WORKERS: [x: number, y: number, facing: number, coat: string][] = [
  [312, 371, 1, LAND.barn], [351, 376, -1, P.accent], [365, 220, -1, LAND.barn],
  [600, 359, 1, P.accent], [684, 154, 1, LAND.barn], [679, 263, -1, P.accent],
];

/** 一串点的包围盒，四周多留 pad，取整到像素 */
function bounds(points: readonly Point[], pad: number): Box {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const x = Math.floor(Math.min(...xs)) - pad, y = Math.floor(Math.min(...ys)) - pad;
  return [x, y, Math.ceil(Math.max(...xs)) + pad - x, Math.ceil(Math.max(...ys)) + pad - y];
}

// 每条路：两头的站，加一个把路拉弯的控制点
const ROUTES = [
  [0, 1, 294, 251], [1, 2, 528, 231], [2, 3, 708, 330], [0, 4, 304, 436],
  [1, 5, 518, 159], [4, 2, 511, 409], [5, 3, 713, 234],
].map(([a, b, x, y]) => {
  const points = pointsOnCurve(STOPS[a], [x, y], STOPS[b]);
  return { a, b, points, box: bounds(points, 6) };
});

// ---------- 画法 ----------

/** 一段三次曲线：两个控制点加终点 */
type Bezier = [number, number, number, number, number, number];

function terrain(g: G, color: string, start: Point, curves: Bezier[]) {
  g.beginPath();
  g.moveTo(...start);
  for (const curve of curves) g.bezierCurveTo(...curve);
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.fillStyle = color;
  g.fill();
}

function tree(g: G, x: number, y: number, size: number, front?: boolean) {
  oval(g, x + size * 0.35, y + 2, size * 0.85, size * 0.23, LAND.shade);
  rect(g, x - 2, y - size * 0.65, 4, size * 0.66, LAND.wood);
  oval(g, x, y - size * 0.72, size * 0.57, size * 0.62, front ? P.accent : LAND.fir);
  oval(g, x - size * 0.19, y - size * 0.92, size * 0.39, size * 0.44, LAND.leaf);
  if (!front) oval(g, x + size * 0.17, y - size * 0.69, size * 0.16, size * 0.13, LAND.field);
}

function cottage(g: G, x: number, y: number, size: number, main?: boolean) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  oval(g, 14, 1, 35, 8, LAND.shade);
  shape(g, [[14, -20], [34, -29], [34, -6], [14, 4]], LAND.wood);
  rect(g, -24, -22, 39, 26, LAND.cream);
  shape(g, [[-30, -21], [-6, -47], [16, -22], [39, -31], [16, -48], [-6, -47]], main ? P.accent : LAND.barn);
  rect(g, -5, -12, 8, 16, LAND.fir);
  rect(g, -18, -14, 6, 7, P.mid);
  line(g, [[-25, 3], [15, 3], [34, -6]], LAND.stone, 1.5);
  g.restore();
}

/** 图片按宽度摆，底边中点落在 (x, y) */
function standing(g: G, image: HTMLImageElement, x: number, y: number, w: number) {
  const h = w * image.height / image.width;
  g.drawImage(image, x - w / 2, y - h, w, h);
}

/** 不动的那张地图：太阳、五层山坡、四块田、草痕、树、农舍、山顶的塔和旗、邮包、羊、石墙 */
function backdrop(g: G, tower: HTMLImageElement, marker: HTMLImageElement) {
  rect(g, 0, 0, W, H, P.sky);
  oval(g, 782, 84, 51, 51, LAND.field);
  terrain(g, LAND.mist, [0, 144], [[106, 126, 143, 41, 264, 89], [365, 140, 412, 41, 534, 76], [668, 121, 678, 96, 764, 127], [895, 169, 917, 69, 960, 77]]);
  terrain(g, LAND.ridge, [0, 217], [[111, 99, 206, 205, 324, 162], [428, 114, 428, 139, 529, 158], [661, 183, 692, 109, 798, 139], [863, 158, 894, 187, 960, 156]]);
  terrain(g, LAND.meadow, [0, 229], [[124, 165, 214, 242, 327, 218], [443, 197, 491, 267, 614, 217], [765, 164, 820, 235, 960, 183]]);
  terrain(g, '#bccd98', [0, 336], [[151, 254, 180, 334, 335, 343], [508, 359, 527, 265, 698, 286], [788, 302, 856, 252, 960, 272]]);
  terrain(g, '#a7bf8d', [0, 497], [[125, 378, 207, 431, 308, 452], [432, 497, 498, 488, 635, 447], [753, 412, 817, 389, 960, 373]]);
  const fields: [polygon: Point[], rows: number[][]][] = [
    [[[147, 273], [209, 234], [291, 248], [259, 302], [192, 319]], [[164, 277, 247, 251], [171, 286, 260, 256], [180, 297, 270, 267], [194, 306, 257, 284]]],
    [[[274, 359], [335, 329], [416, 338], [416, 373], [344, 396], [284, 393]], [[290, 364, 368, 339], [302, 371, 404, 342], [316, 379, 407, 351], [328, 386, 409, 365]]],
    [[[618, 331], [682, 308], [767, 329], [778, 359], [705, 386], [633, 372]], [[634, 336, 693, 315], [646, 345, 722, 322], [653, 356, 747, 329], [674, 366, 756, 339], [695, 373, 764, 350]]],
    [[[459, 462], [512, 425], [574, 432], [609, 467], [563, 505], [471, 495]], [[470, 466, 535, 431], [477, 478, 554, 434], [493, 488, 567, 443], [527, 493, 582, 449]]],
  ];
  for (const [polygon, rows] of fields) {
    shape(g, polygon, LAND.field, '#bdb680', 2);
    for (const [x, y, ex, ey] of rows) line(g, [[x, y], [(x + ex) / 2, (y + ey) / 2 - 3], [ex, ey]], '#b9af79', 2);
  }
  const random = rng(719);
  for (let i = 0; i < 115; i++) {
    const x = random() * W, y = 222 + random() * 338;
    if (STOPS.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < 45)) continue; // 站点周围留白
    line(g, [[x - 3, y + 2], [x, y], [x + 5, y + 1]], y > 431 ? '#829e78' : '#a1b68b', 1.2);
  }
  for (const [x, y, size] of [[158, 392, 23], [196, 409, 21], [206, 382, 17], [348, 471, 17], [375, 481, 20],
    [375, 457, 15], [399, 469, 18], [421, 477, 16], [334, 455, 12], [610, 177, 14], [633, 187, 17],
    [815, 285, 32], [833, 308, 25], [787, 307, 20], [112, 235, 34], [130, 252, 21], [831, 391, 39],
    [864, 415, 31], [57, 522, 54], [101, 544, 43], [149, 542, 38], [756, 549, 40], [806, 531, 52], [863, 551, 48]]) {
    tree(g, x, y, size, y > 520);
  }
  for (const [x, y, s, main] of [[237, 332, 0.83, 1], [209, 341, 0.65], [263, 315, 0.54], [397, 216, 0.65], [438, 210, 0.77, 1],
    [472, 204, 0.55], [544, 324, 0.7], [578, 325, 0.51, 1], [635, 222, 0.7, 1], [666, 216, 0.47], [400, 417, 0.74, 1], [429, 409, 0.51]]) {
    cottage(g, x, y, s, main === 1);
  }
  standing(g, tower, 720, 157, 62);
  standing(g, marker, 743, 131, 25);
  for (const [x, y] of [[234, 364], [244, 369], [444, 434], [451, 428], [619, 244]]) {
    rect(g, x - 5, y - 4, 10, 8, LAND.wood);
    line(g, [[x - 3, y - 2], [x + 3, y + 2]], LAND.cream, 1.2);
  }
  for (const [x, y] of [[591, 363], [582, 368], [613, 373], [598, 381]]) {
    oval(g, x, y, 7, 4, LAND.cream);
    oval(g, x + 5, y + 1, 3, 3, LAND.fir);
  }
  for (const [x, y] of [[175, 468], [231, 475], [679, 455], [749, 424]]) {
    const wall: Point[] = [[x, y], [x + 19, y - 3], [x + 37, y - 12], [x + 53, y - 15]];
    line(g, wall, LAND.stone, 6);
    line(g, wall, '#e6dfbe', 2);
  }
}

// ---------- 玩法 ----------

/** 开过的一段：哪条路、开到哪站、第几秒出发 */
type Leg = { route: number; to: number; at: number };

/** 送信：邮车只能沿路开到相邻的站，路上不接新的指令。legs 按先后记下开过的每一段：哪条路、开到哪站、第几秒出发 */
function useDelivery() {
  const [legs, setLegs] = useState<Leg[]>([]);
  const { progress, miss } = useRound();
  const now = useNow(), still = useStill();
  const last = legs.at(-1), here = last?.to ?? DEPOT;
  const go = (stop: number) => {
    const t = now();
    if (stop === here || (!still && last != null && t - last.at < TRIP)) return;
    const route = ROUTES.findIndex(({ a, b }) => (a === here && b === stop) || (b === here && a === stop));
    if (route < 0) return miss('请走实线道路上的相邻站点。');
    setLegs([...legs, { route, to: stop, at: t }]);
    if (stop === SUMMIT) progress(1);
  };
  return { here, legs, go };
}

// ---------- 部件 ----------

/** 不动的那张地图 */
function Landscape() {
  const tower = useImage(A + 'tower.png'), marker = useImage(A + 'marker.png');
  return <Paint draw={(g) => backdrop(g, tower, marker)} />;
}

/** 一条路：没走过的是蓝虚线，邮车所在站连出去的（near）是绿实线，走过的（driven）变红 */
function Route({ route, near, driven, z }: { route: (typeof ROUTES)[number]; near: boolean; driven: boolean; z: number }) {
  return (
    <Paint box={route.box} z={z} deps={[near, driven]} draw={(g) => {
      g.lineJoin = g.lineCap = 'round';
      if (near || driven) line(g, route.points, P.surface, 10);
      g.setLineDash(near || driven ? [] : [3, 8]);
      line(g, route.points, driven ? P.danger : near ? P.accent : P.mid, near ? 6 : 3.2);
    }} />
  );
}

/** 一个站：圆牌，山顶那个是红的。点它，邮车往这儿开 */
function Stop({ i, onGo }: { i: number; onGo: () => void }) {
  const [x, y] = STOPS[i];
  return (
    <group position={[x, y, 2]}>
      <Paint box={[-17, -17, 34, 34]} draw={(g) => {
        oval(g, 0, 0, 14, 14, '#fff2cc', i === SUMMIT ? P.danger : P.ink, 3);
        oval(g, 0, 0, 5, 5, i === SUMMIT ? P.danger : P.accent);
      }} />
      <Target name={NAMES[i]} width={72} height={68} onPress={onGo} />
    </group>
  );
}

/** 路边干活的人：身子不动，握着农具的那只手一上一下 */
function Worker({ at: [x, y], facing, coat, index }: { at: Point; facing: number; coat: string; index: number }) {
  return (
    <group position={[x, y, 4 + index * 0.01]} scale-x={facing}>
      <Paint box={[-11, -25, 22, 30]} draw={(g) => {
        g.lineJoin = g.lineCap = 'round';
        oval(g, facing, 1, 9, 3, LAND.shade); // 影子不跟着人翻面，始终偏右 1px
        line(g, [[-3, -5], [-4, 0], [-7, 0]], P.ink, 2);
        line(g, [[3, -5], [4, 0], [7, 0]], P.ink, 2);
        shape(g, [[-5, -6], [-5, -14], [5, -14], [6, -6]], coat);
        oval(g, 0, -18, 4.6, 5.4, '#c89469');
        line(g, [[-6, -20], [6, -20]], LAND.field, 3);
      }} />
      <LivePaint box={[1, -21, 22, 21]} z={0.1} draw={(g, t, still) => {
        const phase = still ? 0 : Math.sin(t * 3 + index) * 2.7;
        g.lineJoin = g.lineCap = 'round';
        line(g, [[4, -12], [8, -9 + phase], [14, -11 + phase]], coat, 2.8);
        line(g, [[14, -16 + phase], [16, -2]], LAND.wood, 1.8);
        line(g, [[15, -2], [21, -2]], P.ink, 1.3);
      }} />
    </group>
  );
}

/** 邮车：leg 是它正在开（或刚开完）的那一段，没出过车就停在起点。车头朝行进方向偏一点；停稳以后脚下一圈圈往外漾 */
function Van({ leg }: { leg?: Leg }) {
  const van = useRef<Group>(null!), ring = useRef<Group>(null!);
  const road = leg ? ROUTES[leg.route] : null;
  const path = !leg || !road ? null : road.b === leg.to ? road.points : [...road.points].reverse();
  useTick((t, still) => {
    const ratio = leg && !still ? smooth((t - leg.at) / TRIP) : 1;
    const end = path ? path.length - 1 : 0;
    const [x, y] = path ? path[Math.round(ratio * end)] : STOPS[DEPOT];
    van.current.position.set(x, y - 6, 5);
    van.current.rotation.z = path ? Math.atan2(path[end][1] - path[0][1], path[end][0] - path[0][0]) * 0.32 : 0;
    ring.current.position.set(x, y, 3);
    ring.current.visible = !still && ratio === 1;
  });
  return (
    <>
      <group ref={ring}>
        <LivePaint box={[-36, -30, 72, 60]} draw={(g, t) => {
          const wave = t % 1;
          oval(g, 0, 0, 19 + wave * 15, 14 + wave * 14, null, `rgba(204,101,73,${1 - wave})`, 2);
        }} />
      </group>
      <group ref={van}>
        <Paint box={[-28, -18, 60, 37]} draw={(g) => {
          g.lineJoin = g.lineCap = 'round';
          oval(g, 2, 10, 29, 8, LAND.shade);
          oval(g, -13, 10, 5.4, 5.4, P.ink);
          oval(g, 14, 10, 5.4, 5.4, P.ink);
          shape(g, [[-24, -15], [8, -15], [17, -9], [24, 1], [23, 9], [-24, 9]], P.danger, P.ink, 2);
          shape(g, [[9, -11], [16, -7], [21, 0], [8, 0]], P.mid, P.ink, 1.3);
          rect(g, -19, -10, 22, 13, P.surface);
          line(g, [[-19, -9], [-8, -1], [3, -9]], P.danger, 1.6);
          rect(g, 19, 4, 5, 3, P.surface);
        }} />
      </group>
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { here, legs, go } = useDelivery();
  return (
    <Stage sky="#eef0d1">
      <Landscape />
      {ROUTES.map((route, n) => (
        <Route key={n} route={route} near={route.a === here || route.b === here} driven={legs.some((leg) => leg.route === n)} z={1 + n * 0.01} />
      ))}
      {STOPS.map((_, i) => <Stop key={i} i={i} onGo={() => go(i)} />)}
      {WORKERS.map(([x, y, facing, coat], index) => <Worker key={index} at={[x, y]} facing={facing} coat={coat} index={index} />)}
      <Van leg={legs.at(-1)} />
    </Stage>
  );
}

export default {
  id: 'flat-vector',
  name: '平面矢量',
  kind: '2D',
  about: '层叠田野、忙碌村落和清晰的手绘道路。',
  title: '山间邮路',
  hint: '点击相邻站点，把邮件送到山顶。',
  win: '送达山顶',
  goal: 1,
  tokens: {
    style: 'motion-graphics',
    palette: P,
    type: { weight: 600, serif: false },
    radii: [24, 9],
    border: 1,
    shadow: '0 2px 0 #163346',
  },
  css: `
#room { background: #eef0d1; }
#identity h1 { border-block-end: 2px solid var(--ga-ink); padding-block-end: .1em; }
#tools p { border-radius: 0 20px 20px 0; border-inline-start: 4px solid var(--ga-mid); }
.target span { border: 0; padding: .23em .55em; border-radius: 50em; box-shadow: 0 1px 0 var(--ga-ink); }
.ga-button { border-radius: 50rem; }
.ga-hud { border-style: solid solid dashed; }
.ga-toast { border-radius: 40rem; border-inline-start: 5px solid var(--ga-success); }
`,
  Scene,
} satisfies Pack;
