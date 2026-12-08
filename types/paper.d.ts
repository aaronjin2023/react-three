import type * as THREE from 'three';
import type { Component, NodeProps, QiNode } from './index';

type Vec3 = [number, number, number];
type Range = [min: number, max: number];
type MeshProps = Omit<NodeProps<typeof THREE.Mesh>, 'args' | 'material' | 'geometry' | 'scale'>;
type GroupProps = Omit<NodeProps<typeof THREE.Group>, 'args' | 'scale'>;

// ---------- 印刷 ----------
/** 一个点 [x, y]。印刷里 y 朝上，y = 0 是卡片的底边 */
export type Pt = [x: number, y: number];
/** 一个闭合的轮廓 */
export type Outline = Pt[];
export type Box = { x0: number; y0: number; x1: number; y1: number; w: number; h: number };
/** drawnPiece / P.parts 里用：ink(色) 是一层剪纸，ink(色, 'print') 是平印上去的细节 */
export type Ink = (color: string, how?: 'print') => string;
/** 一层剪纸的做法。数都是倍数，0 = 不要；depth 是这一层有多"厚"（影子、亮边多宽） */
export type LayerOptions = {
  shadow?: number; lip?: number; shade?: number; rim?: number; felt?: number; depth?: number; alpha?: number; light?: Pt;
  shadowColor?: string; lipColor?: string; shadeColor?: string; rimColor?: string;
};
export type MarkKind = 'leaf' | 'dab' | 'dot' | 'tick' | 'scallop' | 'scale' | 'wave' | 'hatch' | 'brick' | 'panel' | 'rivet' | 'stripe' | 'window';
/** 印一张卡时拿到的工具。g 的坐标是卡片自己的单位，y 朝上 */
export interface Print {
  g: CanvasRenderingContext2D;
  box: Box;
  pts: Outline;
  /** 这张卡自己的随机数（同一个 seed 印出来一样） */
  r(): number;
  /** 一个印刷像素有多少单位 */
  px: number;
  /** 卡片短边的长度 */
  U: number;
  fill(color: string): void;
  gradient(from: string, to: string, angle?: number): void;
  /** 轮廓里侧一圈暗下去 */
  innerShade(color: string, options?: { dx?: number; dy?: number; blurPx?: number; alpha?: number }): void;
  /** 成片的花纹 */
  marks(kind: MarkKind, options?: {
    color?: string; alpha?: number; size?: number; units?: boolean; density?: number; angle?: number; region?: Box; width?: number;
    light?: string; lit?: number; dark?: string | null;
  }): void;
  /** 平印：直接往卡上画 */
  draw(draw: (g: CanvasRenderingContext2D, P: Print) => void): void;
  /** 一层剪纸：画出来的形状会带上落在下面的短影子、朝光那边的亮边 */
  layer(shape: ((g: CanvasRenderingContext2D, P: Print) => void) | Path2D | Outline, color?: string, options?: LayerOptions): void;
  /** 一件一件地画，每次 fill 是一层剪纸 */
  parts(draw: (g: CanvasRenderingContext2D, ink: Ink) => void, options?: LayerOptions): void;
  /** 给已经印上的东西加一层毛毡似的斑驳 */
  felt(amount?: number): void;
  /** 标出发光的地方（窗、灯）：用白色画 */
  glow(draw: (g: CanvasRenderingContext2D, P: Print) => void): void;
  /** 剪口：轮廓上一道深色细线，朝光的边里侧一道浅色 */
  rim(options?: {
    width?: number; color?: string; dark?: string; darkWidth?: number | null; light?: Pt; wobble?: number; alpha?: number;
    skip?: ((x0: number, y0: number, x1: number, y1: number) => boolean) | null;
  }): void;
  outline(color: string, options?: { widthPx?: number; misregPx?: Pt; alpha?: number }): void;
  /** 把纸纹叠上去 */
  paper(sheet?: CanvasImageSource | null, strength?: number): void;
}
export type Paint = (P: Print) => void;
/** 一件东西：[轮廓, 怎么印] */
export type Piece = [outline: Outline, paint: Paint];

/** 可重现的随机数 */
export function rng(seed?: number): () => number;
export function mix(a: string, b: string, t: number): string;
/** 调亮（k > 0）或压暗（k < 0） */
export function shade(color: string, k: number): string;
export function rgba(color: string, alpha: number): string;
export function bbox(points: Outline): Box;
/** 现成的轮廓 */
export const shape: {
  rect(w: number, h: number): Outline;
  roundedRect(w: number, h: number, r?: number, segs?: number): Outline;
  ngon(n?: number, r?: number, options?: { phase?: number }): Outline;
  mound(r: () => number, options?: { w?: number; h?: number; lobes?: number; depth?: number; n?: number }): Outline;
  radial(r: () => number, options?: Record<string, unknown>): Outline;
  hill(r: () => number, options?: { w?: number; h?: number; bumps?: number; n?: number }): Outline;
  waves(r: () => number, options?: { w?: number; h?: number; crests?: number; n?: number }): Outline;
  cloud(r: (() => number) | Record<string, unknown>, options?: Record<string, unknown>): Outline;
  fromDrawing(draw: (g: CanvasRenderingContext2D) => void, options?: { w?: number; h?: number; res?: number; simplify?: number; name?: string }): Outline;
};
/** 画图用的几个基本形（都是填色） */
export const draw2: {
  ell(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rotation?: number): void;
  rect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius?: number): void;
  poly(g: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void;
};
/**
 * 画一件东西，轮廓从画里描出来：每次 fill 是一层剪纸，ink(色, 'print') 的是平印的细节（不影响轮廓）。
 * w / h：这幅画大约多宽多高（画的范围是 x ∈ [-w/2, w/2]，y ∈ [0, h]）。要有画布（浏览器里）才能用。
 */
export function drawnPiece(
  draw: (g: CanvasRenderingContext2D, ink: Ink) => void,
  options?: { w?: number; h?: number; res?: number; simplify?: number; finish?: boolean; layered?: boolean; layer?: LayerOptions; name?: string },
): Piece;
/** 一片肥叶子（花瓣、火苗、羽毛）：从 (x, y) 朝 angle 长出去，长 length */
export function fillLeaf(g: CanvasRenderingContext2D, x: number, y: number, length: number, angle: number, widthFactor?: number): void;
/** 一根由粗到细的枝干：从 (x0, y0) 经控制点 (cx, cy) 到 (x1, y1) */
export function fillLimb(g: CanvasRenderingContext2D, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w0: number, w1: number, n?: number): void;
/** 穿过一串控制点 [[x, z], …] 的平滑路线：pts 是加密后的点，dist(x, z) 是离这条线多远 */
export function pathLine(control: Pt[], options?: { step?: number }): { pts: Pt[]; dist(x: number, z: number): number };

// ---------- 台子 ----------
export interface Paper {
  stock: string; ground: string; heroHeight: number; printScale: number;
  /** 画面形状：相对 16:9 的宽、高，侧向留了多少，放大了多少 */
  frame: { wide: number; tall: number; lat: number; mag: number };
  /** 镜头看着的点 */
  target: THREE.Vector3;
  seed(): number;
  flap(object: THREE.Object3D, options?: { size?: number; up?: boolean; key?: unknown }): void;
  /** 纸纹；没有画布的环境里没有 */
  sheet?: HTMLCanvasElement; map?: THREE.Texture; normalMap?: THREE.Texture; unitsPerTile?: number;
}
export function usePaper(): Paper;

export const PaperStage: Component<{
  /** 纸色 */
  stock?: string;
  /** 纸面的底色，也是画面的底色 */
  ground?: string;
  /** 这个世界里"一个人"多高 */
  heroHeight?: number;
  /** 印刷精细几倍（4K 出图给 2） */
  printScale?: number;
  /** 翻折出不出纸声 */
  sound?: boolean;
  children?: QiNode;
}>;
export const PaperCamera: Component<{
  yaw?: number; pitch?: number; dist?: number; fov?: number; target?: Vec3;
  /** 窄画面裁掉两边时要保住的点 [x, z] */
  subject?: [x: number, z: number] | null;
  /** 画面比 16:9 窄时改成拉远镜头，直到还看得见 16:9 画面的这么多 */
  fit?: number;
  drag?: boolean; drift?: boolean; near?: number; far?: number;
}>;
export const PaperLights: Component<{
  color?: THREE.ColorRepresentation; intensity?: number; direction?: Vec3;
  fill?: THREE.ColorRepresentation; fillIntensity?: number; fillDirection?: Vec3;
  sky?: THREE.ColorRepresentation; bounce?: THREE.ColorRepresentation; skyIntensity?: number;
  /** 影子里透出来的颜色 */
  leak?: THREE.ColorRepresentation;
  wrap?: number;
  target?: Vec3; extent?: number; distance?: number; mapSize?: number; softness?: number; maxPenumbra?: number;
}>;
/** 印地面时给 draw 的工具。坐标是世界里的 x、z，X() / Z() 换成画布像素 */
export interface GroundTools {
  g: CanvasRenderingContext2D; W: number; H: number; ppu: number;
  X(x: number): number; Z(z: number): number; rnd(): number;
  washes(colors: string[], options?: { scales?: [count: number, r0: number, r1: number, alpha: number][] }): void;
  torn(outline: Pt[], fill: string, fringe?: string): void;
  bandOf(points: Pt[], half: number | ((t: number) => number)): Pt[];
  line(points: Pt[], width: number, color: string): void;
  drifts(draw: (px: number, py: number) => void, options?: { n?: number; inside?: number; outside?: number; threshold?: number }): void;
}
export const Ground: Component<{
  /** 要是稳定的引用，换一个就重印 */
  draw?: (tools: GroundTools) => void;
  bounds?: { x0: number; x1: number; z0: number; z1: number };
  ppu?: number; seed?: number; beyond?: number;
}>;
export function lensFor(fov: number, aspect: number, closer?: number): { fovY: number; wide: number; tall: number; lat: number; mag: number };

export const LENS_DEFAULTS: {
  focusBand: number; ramp: number; maxBlur: number; nearGain: number; farGain: number; depthWeight: number; taps: number; highlightBoost: number;
  falloff: number; falloffTint: number; edgeLine: number; edgeLineColor: string; edgeLinePx: number;
  ao: number; aoRadius: number; aoBias: number; aoTint: string;
  exposure: number; tint: Vec3; saturation: number; contrast: number; greenDesat: number; shadowTint: string; shadowLift: number;
  haze: string; hazeStart: number; hazeEnd: number; hazeAmount: number;
  vignette: number; vignetteColor: string; grain: number; grainSize: number; chroma: number; sharpen: number;
};
export const Lens: Component<Partial<typeof LENS_DEFAULTS> & {
  /** 必须清楚的那个点 */
  focus?: Vec3;
  /** focus 变了以后挪过去多快；0 = 直接到 */
  ease?: number;
}>;

// ---------- 折页和卡片 ----------
export const Popup: Component<GroupProps & {
  x?: number; z?: number; y?: number;
  /** 绕竖轴转多少（弧度）；不给就朝着镜头，再偏 turn */
  yaw?: number; turn?: number;
  open?: boolean; delay?: number;
  /** 这件东西多高：越大的纸翻得越慢 */
  height?: number;
  /** 立好以后往后仰多少（弧度） */
  rest?: number;
  /** 风里晃多少（0–1） */
  sway?: number;
  /** 躺平以后藏起来 */
  hide?: boolean;
  children?: QiNode;
}>;
/** 跟着所在折页的开合走：fn(p)，p 从 0（平躺）到 1（立好） */
export function useFold(fn: (p: number) => void): void;

export type PrintOptions = {
  back?: 'kraft' | 'mirror' | Paint | false;
  holes?: Outline[] | null;
  folds?: readonly ('bottom' | 'top' | 'left' | 'right')[] | ((x0: number, y0: number, x1: number, y1: number) => boolean);
  edge?: number; ppu?: number; soft?: boolean; seed?: number; contact?: number; rimLight?: Pt; glow?: number; glowColor?: string;
};
export type Printed = { materials: THREE.Material[]; box?: Box; color?: string; dispose(): void };
/** 把一个轮廓的印刷做出来，可以给很多张卡共用。outline 和 paint 要是稳定的引用 */
export function usePrint(outline: Outline, paint?: Paint, options?: PrintOptions & { scale?: number }): Printed;
export function usePrint(outline: Outline | null, paint?: Paint, options?: PrintOptions & { scale?: number }): Printed | null;
export function clipHalf(outline: Outline, side?: 1 | -1): Outline;

type CardProps = PrintOptions & {
  outline: Outline; paint?: Paint;
  /** usePrint 印好的那一张 */
  print?: Printed | null;
  thickness?: number; scale?: number;
};
export const Card: Component<MeshProps & CardProps & {
  /** 按另一个轮廓来剪，印刷还是整张的 */
  cut?: Outline;
}>;
export const Cross: Component<GroupProps & CardProps & {
  /** 两片之间张开多少度 */
  angle?: number;
}>;
export const BoxFold: Component<GroupProps & {
  w?: number; d?: number; wallH?: number; roofH?: number; overhang?: number;
  paints?: { front?: Paint; gable?: Paint; roof?: Paint };
  thickness?: number; edge?: number; ppu?: number; soft?: boolean; seed?: number;
  /** 立在屋脊上的东西 */
  children?: QiNode;
}>;

export class PaperMaterial extends THREE.MeshLambertMaterial {}
export class FlapSpring {
  constructor(options?: { p?: number; size?: number });
  readonly p: number;
  readonly atRest: boolean;
  set(target: number): void;
  step(dt: number): number;
  reset(p: number): void;
}
export function windSway(t: number, x: number, z: number, options?: { amp?: number; hz?: number; phase?: number; dir?: [number, number]; heroHeight?: number }): number;

// ---------- 生气 ----------
type LifeBox = { w: number; d: number; h: number };
export const cuts: Record<'leaf' | 'petal' | 'flake' | 'disc' | 'confetti', () => Outline>;
export const Fallers: Component<{
  count?: number; colors?: string[]; cut?: keyof typeof cuts | Outline; size?: Range; fall?: Range; sway?: number; tumble?: number;
  /** 落地后留几秒 */
  land?: number;
  wind?: [x: number, z: number]; drift?: number; box?: LifeBox; seed?: number;
}>;
export const Puffs: Component<{
  count?: number; life?: number; rise?: number; size?: Range; drift?: number; wobble?: number; spin?: number; colors?: string[];
  wind?: [x: number, z: number]; seed?: number;
}>;
export const CloudShadows: Component<{
  count?: number; size?: Range; alpha?: number; speed?: number; color?: THREE.ColorRepresentation; wind?: [x: number, z: number]; box?: LifeBox; seed?: number;
}>;
