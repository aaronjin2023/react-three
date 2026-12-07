// 画布 2D 的几个小画法，给 <Paint draw> 用。照 Game-Anything 风格包的 _shared/draw.mjs（MIT，见上一级的 README）。

function path(g, points) {
  g.beginPath();
  for (const [i, [x, y]] of points.entries()) (i ? g.lineTo(x, y) : g.moveTo(x, y));
}

/** 闭合多边形：填色、描边都可省 */
export function shape(g, points, fill, stroke, width = 1) {
  path(g, points);
  g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

export function line(g, points, color, width = 1) {
  path(g, points);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}

export function oval(g, x, y, rx, ry, fill, stroke, width = 1, rotate = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rotate, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.stroke(); }
}

export function rect(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

/** 二次曲线上的 n+1 个点 */
export function pointsOnCurve(from, control, to, n = 32) {
  const mix = (a, b, t) => a + (b - a) * t;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [mix(mix(from[0], control[0], t), mix(control[0], to[0], t), t),
      mix(mix(from[1], control[1], t), mix(control[1], to[1], t), t)];
  });
}
