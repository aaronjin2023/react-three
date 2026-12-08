// 画布 2D 的几个小画法，给 <Paint draw> 用。照 Game-Anything 风格包的 _shared/draw.mjs（MIT，见上一级的 README）。

export type G = OffscreenCanvasRenderingContext2D; // 贴图都画在不进页面的画布上
export type Point = readonly [number, number];
/** 能当填色、描边用的：颜色字符串，或者画布的渐变、图案 */
export type Ink = string | CanvasGradient | CanvasPattern;

function path(g: G, points: readonly Point[]) {
  g.beginPath();
  for (const [i, [x, y]] of points.entries()) (i ? g.lineTo(x, y) : g.moveTo(x, y));
}

/** 闭合多边形：填色、描边都可省 */
export function shape(g: G, points: readonly Point[], fill?: Ink | null, stroke?: Ink | null, width = 1) {
  path(g, points);
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

export function line(g: G, points: readonly Point[], color: Ink, width = 1) {
  path(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

export function oval(g: G, x: number, y: number, rx: number, ry: number, fill?: Ink | null, stroke?: Ink | null, width = 1, rotate = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rotate, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

export function rect(g: G, x: number, y: number, w: number, h: number, color: Ink) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

/** 二次曲线上的 n+1 个点 */
export function pointsOnCurve(from: Point, control: Point, to: Point, n = 32): Point[] {
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return Array.from({ length: n + 1 }, (_, i): Point => {
    const t = i / n;
    return [mix(mix(from[0], control[0], t), mix(control[0], to[0], t), t),
      mix(mix(from[1], control[1], t), mix(control[1], to[1], t), t)];
  });
}
