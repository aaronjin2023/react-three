// 卡片：一个剪出来的轮廓，有纸的厚度，面上是印刷。纸模里立着的东西都是它，或者几张它拼的（十字插、盒式折的小屋）。
// 卡片怎么印、十字插和小屋怎么折，做法和数值来自 papercraft 技能 v0.7.0 的 paperkit-3d.js（作者 xikhar，MIT），这里写成了组件。
import * as THREE from 'three';
import { h } from '../element.ts';
import type { NodeProps } from '../elements.ts';
import { useEffect, useMemo, useRef } from '../hooks.ts';
import type { Props, QiNode } from '../types.ts';
import { PaperMaterial } from './material.ts';
import { useFold } from './popup.ts';
import { mix, printCard, rng, shade, shape, toRGB } from './print.ts';
import type { Box, Outline, Paint, Print, Pt } from './print.ts';
import { usePaper } from './stage.ts';
import type { Paper } from './stage.ts';

type MeshProps = Omit<NodeProps<typeof THREE.Mesh>, 'args' | 'material' | 'geometry' | 'scale'>;
type GroupProps = Omit<NodeProps<typeof THREE.Group>, 'args' | 'scale'>;
type FoldTest = (x0: number, y0: number, x1: number, y1: number) => boolean;
type Folds = readonly ('bottom' | 'top' | 'left' | 'right')[] | FoldTest;

export type PrintOptions = {
  back?: 'kraft' | 'mirror' | Paint | false;
  holes?: Outline[] | null;
  folds?: Folds;
  edge?: number; ppu?: number; soft?: boolean; seed?: number; contact?: number; rimLight?: Pt; glow?: number; glowColor?: string;
};
export type Printed = { materials: PaperMaterial[]; box?: Box; color?: string; dispose(): void };
type Settings = Required<Omit<PrintOptions, 'rimLight' | 'holes'>> & { holes: Outline[] | null; rimLight?: Pt; scale: number };
export type CardProps = PrintOptions & {
  outline: Outline; paint?: Paint;
  /** usePrint 印好的那一张 */
  print?: Printed | null;
  thickness?: number; scale?: number;
};

const BOTTOM: Folds = ['bottom'], TOP: Folds = ['top'], WALL: Folds = ['bottom', 'left', 'right'];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 卡片侧边（纸的厚度）的颜色：印刷的平均色压暗，掺一点纸芯。不能是浅色的边，那样像贴纸的白边
function edgeColor(printColor: string, core = '#f4e6c8') {
  const [r, g, b] = toRGB(printColor), lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.42 ? mix(shade(printColor, -0.5), core, 0.06) : mix(shade(printColor, -0.45), core, 0.1);
}

// 哪些直边是折线：折线上不印剪口那道边（一张纸弯过去，没有切面）
function foldSkip(folds: Folds, box: Box): FoldTest | null {
  if (typeof folds === 'function') return folds;
  if (!folds?.length) return null;
  const e = 1e-4 * Math.max(box.w, box.h), on = (v: number, t: number) => Math.abs(v - t) < e;
  return (x0: number, y0: number, x1: number, y1: number) => folds.some((f) =>
    (f === 'bottom' && on(y0, box.y0) && on(y1, box.y0)) || (f === 'top' && on(y0, box.y1) && on(y1, box.y1)) ||
    (f === 'left' && on(x0, box.x0) && on(x1, box.x0)) || (f === 'right' && on(x0, box.x1) && on(x1, box.x1)));
}

/** 把一个闭合轮廓沿 x = 0 切开，留一边（side = 1 留 x ≥ 0 的那半） */
export function clipHalf(pts: Outline, side: 1 | -1 = 1): Outline {
  const out: Outline = [], inside = (p: Pt) => p[0] * side >= 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b);
    if (ia) out.push(a);
    if (ia !== ib) { const t = a[0] / (a[0] - b[0]); out.push([0, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}

// 轮廓拉出纸的厚度。三样材质时把正反两个面分开：0 正面，1 侧边，2 背面
function cardGeometry(outline: Outline, holes: Outline[] | null | undefined, thickness: number, twoFaces: boolean) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  if (holes?.length) s.holes = holes.map((hole) => new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
  const geo = new THREE.ExtrudeGeometry(s, { depth: thickness, bevelEnabled: false, curveSegments: 1 });
  geo.translate(0, 0, -thickness / 2);
  if (twoFaces) { // ExtrudeGeometry 的面：先是背面那一片，再是正面，最后是侧边
    const lids = geo.groups.find((g) => g.materialIndex === 0)!, sides = geo.groups.find((g) => g.materialIndex === 1)!;
    geo.clearGroups();
    geo.addGroup(lids.start, lids.count / 2, 2);
    geo.addGroup(lids.start + lids.count / 2, lids.count / 2, 0);
    geo.addGroup(sides.start, sides.count, 1);
  }
  return geo;
}

function makePrint(paper: Paper, outline: Outline, paint: Paint | undefined, o: Settings): Printed {
  if (!paper.sheet) { // 没有画布的环境：素色的纸，够把结构搭起来
    const plain = new PaperMaterial({ color: paper.stock });
    return { materials: [plain, plain], dispose: () => plain.dispose() };
  }
  const pxPerUnit = (o.soft ? 0.7 : 1) * o.ppu / o.scale, effects = o.soft ? 0 : 1, bleed = '#d9c8a8';
  const common = { scale: paper.printScale, sheet: paper.sheet, bleed };
  // 贴着纸面的那一段压暗一点，再印剪口：轮廓上一道深色的细线，朝光的那几条边里侧一道浅色；折线上都没有
  const finish = (P: Print) => {
    if (o.contact > 0) P.draw((g) => {
      const gr = g.createLinearGradient(0, P.box.y0, 0, P.box.y0 + 0.4);
      gr.addColorStop(0, `rgba(60,34,14,${o.contact})`); gr.addColorStop(1, 'rgba(60,34,14,0)');
      g.fillStyle = gr; g.fillRect(P.box.x0 - 1, P.box.y0 - 1, P.box.w + 2, 0.4 + 1);
    });
    if (o.edge > 0) P.rim({ width: o.edge / o.scale, color: 'auto', skip: foldSkip(o.folds, P.box), light: o.rimLight ?? [-0.55, 0.83] });
  };
  const front = printCard(outline, { ...common, pxPerUnit, seed: o.seed, effects, holes: o.holes, paint: (P) => { if (paint) paint(P); else P.fill('#efe6d2'); finish(P); } });
  const { x0, x1, y0, w, h: height } = front.box, made: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { made.push(x); return x; };
  const texture = (canvas: HTMLCanvasElement, flip: boolean) => {
    const t = keep(new THREE.CanvasTexture(canvas));
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = paper.map!.anisotropy;
    t.repeat.set((flip ? -1 : 1) / w, 1 / height);
    t.offset.set(flip ? x1 / w : -x0 / w, -y0 / height);
    return t;
  };
  // 每张纸的深浅差一点点："同一个颜色"其实是从几张不太一样的纸上剪下来的
  const k = 1 + (rng(o.seed * 7919 + 13)() * 2 - 1) * 0.04;
  const tint = new THREE.Color().setRGB(k * (1 + (k - 1) * 0.35), k, k * (1 - (k - 1) * 0.5));
  const face = (map: THREE.Texture) => { const m = keep(new PaperMaterial({ map, normalMap: paper.normalMap, color: tint })); m.normalScale.set(0.7, 0.7); return m; };

  const materials = [face(texture(front.canvas, false))];
  if (front.glow) Object.assign(materials[0], { emissiveMap: texture(front.glow, false), emissiveIntensity: o.glow }).emissive.set(o.glowColor);
  const side = keep(new PaperMaterial({ color: edgeColor(front.mean), map: paper.map, normalMap: paper.normalMap }));
  side.normalScale.set(0.25, 0.25);
  materials.push(side);
  if (o.back === 'mirror') materials.push(face(texture(front.canvas, true)));
  else if (o.back) { // 背面只在翻折的半路上露一下：印成正面一半的精度
    const flip = (pts: Outline): Outline => pts.map(([x, y]): Pt => [-x, y]);
    const paintBack = typeof o.back === 'function' ? o.back
      : (P: Print) => { P.fill(mix(front.mean, '#e8d3ac', 0.45)); P.innerShade('#5a3a20', { alpha: 0.25, blurPx: 10 }); finish(P); };
    const back = printCard(flip(outline), { ...common, pxPerUnit: pxPerUnit * 0.5, seed: o.seed + 1, effects: 0, holes: o.holes?.map(flip), paint: paintBack });
    materials.push(face(texture(back.canvas, true)));
  }
  return { materials, box: front.box, color: front.mean, dispose: () => made.forEach((x) => x.dispose()) };
}

/**
 * 把一个轮廓的印刷做出来（正面、侧边、背面三样材质）。印一次可以给很多张卡用：
 *   const leaf = usePrint(outline, paint);   …   <Card outline={outline} print={leaf} />
 * outline（[[x, y], …]，y 朝上，y = 0 是底边）和 paint（(P) => …，P 是印刷的工具）要是稳定的引用：模块里的常量，
 * 或者 useMemo 出来的；换了就重印一遍。outline 给 null 就不印，返回 null。
 * back：'kraft' 背面是牛皮纸色 | 'mirror' 背面是同一张印刷的镜像（两面都看得见的东西）| 自己的 paint | false 不印。
 * folds：哪些边是折线，['bottom'、'top'、'left'、'right'] 里挑，或者 (x0, y0, x1, y1) => 是不是。edge：剪口那道边多宽。
 * ppu：一个单位印多少像素。soft：这张反正会被镜头虚掉，印粗一点、不做层次，快一倍。scale：这张卡会被放大缩小多少，印刷跟着调。
 * contact：贴着纸面那一段压暗多少。glow：印刷里发光的部分（P.glow）多亮，白天 0.35 上下，夜里 1 以上。
 */
export function usePrint(outline: Outline, paint?: Paint, options?: PrintOptions & { scale?: number }): Printed;
export function usePrint(outline: Outline | null, paint?: Paint, options?: PrintOptions & { scale?: number }): Printed | null;
export function usePrint(outline: Outline | null, paint?: Paint, { back = 'kraft', holes = null, folds = BOTTOM, edge = 0.08, ppu = 40, soft = false, scale = 1, seed, contact = 0.12, rimLight, glow = 0.35, glowColor = '#ffc45a' }: PrintOptions & { scale?: number } = {}): Printed | null {
  const paper = usePaper();
  const auto = useMemo(() => paper.seed(), []);
  const print = useMemo(
    () => (outline ? makePrint(paper, outline, paint, { back, holes, folds, edge, ppu, soft, scale, seed: seed ?? auto, contact, rimLight, glow, glowColor }) : null),
    [paper, outline, paint, back, holes, String(folds), edge, ppu, soft, scale, seed, contact, String(rimLight), glowColor],
  );
  useEffect(() => () => print?.dispose(), [print]);
  useEffect(() => { if (print?.materials[0].emissiveMap) print.materials[0].emissiveIntensity = glow; }, [print, glow]);
  return print;
}

const PRINT_OPTIONS = ['back', 'holes', 'folds', 'edge', 'ppu', 'soft', 'seed', 'contact', 'rimLight', 'glow', 'glowColor'];
// 把属性分成两堆：给印刷的，和落到三维对象上的
function split(props: Props): [PrintOptions, Props] {
  const print: Props = {}, rest: Props = {};
  for (const k in props) {
    if (!PRINT_OPTIONS.includes(k)) rest[k] = props[k];
    else if (props[k] !== undefined) print[k] = props[k];
  }
  return [print, rest];
}

/**
 * 一张卡。立在 XY 平面里，面朝 +Z，轮廓的 y = 0 是它的底边。
 *   <Card outline={pts} paint={paint} />        自己印
 *   <Card outline={pts} print={shared} />       用 usePrint 印好的那一张（几十棵树共用六张印刷）
 * cut：按另一个轮廓来剪（比如只要半张），印刷还是整张的。thickness：纸多厚，主角身高的 1.5%–3%（薄了像贴图，厚了像泡沫板）。
 * scale：放大缩小（一个数），印刷的精度跟着调。印刷的选项见 usePrint；其余属性落到 mesh 上。
 */
export function Card({ outline, paint, print, cut, thickness = 0.08, scale = 1, ...props }: MeshProps & CardProps & {
  /** 按另一个轮廓来剪，印刷还是整张的 */
  cut?: Outline;
}) {
  const [options, rest] = split(props);
  const own = usePrint(print ? null : outline, paint, { ...options, scale: typeof scale === 'number' ? scale : 1 });
  const { materials } = (print ?? own)!;
  const twoFaces = materials.length > 2, shapeOf = cut ?? outline;
  const geometry = useMemo(() => cardGeometry(shapeOf, options.holes, thickness, twoFaces), [shapeOf, options.holes, thickness, twoFaces]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return h('mesh', { castShadow: true, receiveShadow: true, ...rest, scale, geometry, material: materials });
}

/**
 * 十字插：一张卡，再沿中线插进另一张（实际是前后两个半张），从哪边看都有厚度。树、柱子、路障这类立着又"圆"的东西用它。
 * 另一片用的是同一张印刷，暗一点点。放在 <Popup> 里的话，两个半张跟着折页转出来，合上时平贴在主卡上。
 * angle：两片之间张开多少度。印刷默认两面都印（back="mirror"）。其余同 Card。
 */
export function Cross({ outline, paint, print, angle = 90, thickness = 0.08, scale = 1, ...props }: GroupProps & CardProps & {
  /** 两片之间张开多少度 */
  angle?: number;
}) {
  const [options, rest] = split(props);
  const own = usePrint(print ? null : outline, paint, { back: 'mirror', ...options, scale });
  const main = (print ?? own)!;
  const halves = useMemo(() => ([1, -1] as const).map((side) => clipHalf(outline, side)), [outline]);
  const second = useMemo(() => ({ materials: main.materials.map((m) => { const c = m.clone(); c.color.multiplyScalar(0.92); return c; }) }), [main]);
  useEffect(() => () => second.materials.forEach((m) => m.dispose()), [second]);

  const front = useRef<THREE.Object3D>(null!), behind = useRef<THREE.Object3D>(null!);
  useFold((p) => { // 折页开到一成多才开始转，八成的时候转到位：先立起来，再张开
    front.current.rotation.y = behind.current.rotation.y = -THREE.MathUtils.degToRad(angle) * smooth(0.12, 0.82, p);
  });

  return h('group', { ...rest, scale },
    h(Card, { outline, print: main, thickness }),
    h('group', { ref: front, 'position-z': thickness * 1.02 }, h(Card, { outline, cut: halves[0], print: second, thickness })),
    h('group', { ref: behind, 'position-z': -thickness * 1.02 }, h(Card, { outline, cut: halves[1], print: second, thickness })));
}

// 山墙的折线：贴着正墙的那条竖边，和贴着纸面的底边
const gableFolds = (x0: number, y0: number, x1: number, y1: number) => (Math.abs(x0) < 1e-6 && Math.abs(x1) < 1e-6) || (Math.abs(y0) < 1e-6 && Math.abs(y1) < 1e-6);

/**
 * 盒式折的小屋：正墙接在折线上，两片山墙接在正墙两边，前坡接在墙顶，后坡接在屋脊。放在 <Popup> 里用：合上时山墙贴在正墙背面，
 * 屋顶平铺在墙顶之外；立起来时山墙先转出来，屋顶再盖上去，谁也不穿过谁。没有后墙（从前上方看不见）。
 *   <Popup x={0} z={-10} height={5}> <BoxFold w={6} d={4.2} wallH={3.4} roofH={1.5} paints={paints}> <Card …招牌… /> </BoxFold> </Popup>
 * w 正面宽，d 进深，wallH 墙高，roofH 屋顶高，overhang 屋檐挑出多少。paints：{ front, gable, roof } 三样印刷（要是稳定的引用）。
 * children 立在屋脊上（招牌、烟囱），跟着屋顶一起折，立起来以后是直的。
 */
export function BoxFold({ w = 4, d = 3, wallH = 3, roofH = 1.8, overhang = 0.2, paints = {}, thickness = 0.08, edge = 0.06, ppu, soft, seed, children, ...props }: GroupProps & {
  w?: number; d?: number; wallH?: number; roofH?: number; overhang?: number;
  paints?: { front?: Paint; gable?: Paint; roof?: Paint };
  thickness?: number; edge?: number; ppu?: number; soft?: boolean; seed?: number;
  /** 立在屋脊上的东西 */
  children?: QiNode;
}) {
  const paper = usePaper();
  const base = useMemo(() => seed ?? paper.seed() * 31, [seed]);
  const o = useMemo(() => {
    const rise = Math.hypot(d / 2, roofH), run = rise + overhang, span = w + 2 * overhang; // 坡面从屋脊到屋檐多长
    const gable = (side: number): Outline => { // 五边形，x 从贴着正墙的那条边（0）量到进深
      const pts = [[-d / 2, 0], [d / 2, 0], [d / 2, wallH], [0, wallH + roofH], [-d / 2, wallH]].map(([x, y]): Pt => [(x + d / 2) * side, y]);
      return side > 0 ? pts : pts.reverse();
    };
    return {
      rise, pitch: Math.atan2(roofH, d / 2), front: shape.rect(w, wallH), right: gable(1), left: gable(-1),
      slopeFront: shape.rect(span, run).map(([x, y]): Pt => [x, y - overhang]), slopeBack: shape.rect(span, run),
    };
  }, [w, d, wallH, roofH, overhang]);

  const G = () => useRef<THREE.Group>(null!);
  const right = G(), left = G(), roof = G(), roofBack = G(), ridge = G();
  useFold((p) => {
    const walls = smooth(0.1, 0.6, p), top = smooth(0.45, 0.95, p);
    right.current.rotation.y = Math.PI - (Math.PI / 2) * walls;   // 贴在正墙背面 → 转出来站直
    left.current.rotation.y = -Math.PI + (Math.PI / 2) * walls;
    roof.current.rotation.x = -(Math.PI / 2 - o.pitch) * top;      // 平铺在墙顶之外 → 往后倒到屋顶的坡度
    roofBack.current.rotation.x = -2 * o.pitch * top;              // 接着前坡 → 翻过屋脊落到后坡
    ridge.current.rotation.x = -roof.current.rotation.x;           // 屋脊上的东西始终是直的
  });

  const card = { thickness, edge, ppu, soft };
  return h('group', props,
    h(Card, { ...card, outline: o.front, paint: paints.front, folds: WALL, seed: base }),
    h('group', { ref: right, position: [w / 2, 0, -thickness] }, h(Card, { ...card, outline: o.right, paint: paints.gable, folds: gableFolds, seed: base + 3 })),
    h('group', { ref: left, position: [-w / 2, 0, -thickness] }, h(Card, { ...card, outline: o.left, paint: paints.gable, folds: gableFolds, seed: base + 5 })),
    h('group', { ref: roof, position: [0, wallH, thickness * 1.1] }, // 比墙面凸出一丝：合上的时候不和墙抢深度
      h(Card, { ...card, outline: o.slopeFront, paint: paints.roof, folds: TOP, seed: base + 7 }),
      h('group', { ref: roofBack, 'position-y': o.rise }, h(Card, { ...card, outline: o.slopeBack, paint: paints.roof, folds: BOTTOM, seed: base + 9 })),
      h('group', { ref: ridge, position: [0, o.rise, thickness * 1.5] }, children)));
}
