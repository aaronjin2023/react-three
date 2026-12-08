// 机械蜻蜓的尺寸和排布：哪些形状要算（齿轮、翅、车出来的壳），翅、足、腹节各有几份、各在哪。
// 这里只有数据和几何，不画东西；画法在 look.ts，零件在 parts.tsx，拼装在 dragonfly.tsx。
import * as THREE from 'three';

export type Vec3 = [number, number, number];

// ---------- 几何：需要算的形状在这里造一次 ----------
function gearGeometry(teeth: number, r: number) {
  const s = new THREE.Shape();
  const step = (Math.PI * 2) / teeth, root = r * 0.84;
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    // 一个齿：齿根 → 斜上 → 齿顶 → 斜下
    for (const [rr, f] of [[root, 0], [root, 0.26], [r, 0.4], [r, 0.66], [root, 0.8]]) {
      const x = Math.cos(a + step * f) * rr, y = Math.sin(a + step * f) * rr;
      if (i === 0 && f === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
  }
  s.closePath();
  const hole = (cx: number, cy: number, radius: number) => {
    const p = new THREE.Path();
    p.absarc(cx, cy, radius, 0, Math.PI * 2, true);
    s.holes.push(p);
  };
  hole(0, 0, r * 0.22);
  for (let k = 0; k < 5; k++) hole(Math.cos((k / 5) * Math.PI * 2) * r * 0.54, Math.sin((k / 5) * Math.PI * 2) * r * 0.54, r * 0.15);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1, curveSegments: 14 });
  g.translate(0, 0, -0.03);
  return g;
}

// 翅膀在自己的二维坐标里造：u 沿翼展，v 沿弦向（前缘为正）
function makeWing(L: number, W: number) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.05);
  shape.bezierCurveTo(L * 0.3, 0.15, L * 0.8, 0.13, L, 0);
  shape.bezierCurveTo(L * 1.03, -W * 0.5, L * 0.86, -W, L * 0.6, -W);
  shape.bezierCurveTo(L * 0.3, -W, L * 0.1, -W * 0.45, 0, -0.08);
  const outline = shape.getPoints(40);
  // 翼展 u 处的前缘和后缘
  const chord = (u: number) => {
    let lead = -Infinity, trail = Infinity;
    for (let i = 0; i < outline.length; i++) {
      const a = outline[i], b = outline[(i + 1) % outline.length];
      if ((a.x - u) * (b.x - u) > 0 || a.x === b.x) continue;
      const v = a.y + ((u - a.x) / (b.x - a.x)) * (b.y - a.y);
      lead = Math.max(lead, v);
      trail = Math.min(trail, v);
    }
    return [lead, trail];
  };
  // 翅脉：四条纵脉把翅面分成五条带，每条带里的横脉错开排，越靠后缘格子越大
  const at = (u: number, f: number) => {
    const [lead, trail] = chord(u);
    return lead + (trail - lead) * f;
  };
  const lines = [];
  const seg = (u0: number, f0: number, u1: number, f1: number) => lines.push(u0, at(u0, f0), 0, u1, at(u1, f1), 0);
  const F = [0, 0.14, 0.32, 0.56, 0.8, 1];
  for (let b = 1; b < F.length - 1; b++) for (let u = 0.05; u < L - 0.2; u += 0.1) seg(u, F[b], u + 0.1, F[b]);
  let n = 0;
  const jitter = () => 0.7 + 0.6 * Math.abs(Math.sin(++n * 127.1) * 43758.5453 % 1); // 固定的伪随机：间距不齐才像翅脉
  for (let b = 0; b < F.length - 1; b++) {
    const gap = 0.055 + b * 0.03;
    for (let u = 0.12 + (b % 2) * gap * 0.5; u < L - 0.12; u += gap * jitter()) seg(u, F[b], u - 0.02 * (b + 1), F[b + 1]);
  }
  for (let i = 0; i < outline.length - 1; i++) lines.push(outline[i].x, outline[i].y, 0, outline[i + 1].x, outline[i + 1].y, 0);
  const lattice = new THREE.BufferGeometry();
  lattice.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  // 翼膜的脏：沿翼展从深到浅
  const film = new THREE.ShapeGeometry(shape, 28);
  const p = film.attributes.position, c = new Float32Array(p.count * 3), col = new THREE.Color();
  for (let i = 0; i < p.count; i++) col.lerpColors(ROOT, TIP, Math.min(1, Math.max(0, p.getX(i) / L)) ** 1.4).toArray(c, i * 3);
  film.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return { L, W, chord, film, lattice };
}
const ROOT = new THREE.Color('#5f4f36'), TIP = new THREE.Color('#cbbd9c');

const half = (points: number[][], start: number, length: number) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 28, start, length);
// 胸腔外形：沿机身方向的半径曲线，车一圈；只车一部分就是一片壳
const THORAX = [[0.17, 0], [0.33, 0.14], [0.43, 0.45], [0.46, 0.85], [0.41, 1.25], [0.3, 1.52], [0.21, 1.62]];
const PLATE = [[0.455, 0.36], [0.485, 0.85], [0.44, 1.22], [0.36, 1.4]];

export const G = {
  shell: half(THORAX, 0.07, Math.PI - 0.14),
  collar: half([[0.403, 1.29], [0.386, 1.335]], 0.07, Math.PI - 0.14), // 贴在壳面外一点的一圈黄铜箍
  dorsal: half(PLATE, Math.PI - 0.52, 1.04),
  belly: half(PLATE.map(([r, y]) => [r - 0.02, y]), -0.42, 0.84),
  gearBig: gearGeometry(16, 0.25),
  gearSmall: gearGeometry(9, 0.145),
};
// 侧舱壳上的六角螺栓：沿壳的上下两条边各三颗。[x, y, z, 绕 z 的转角]
export const BOLTS = [0.62, Math.PI - 0.7].flatMap((phi) => [[0.435, 0.45], [0.465, 0.85], [0.415, 1.25]]
  .map(([r, z]) => [r * Math.sin(phi), -r * Math.cos(phi), z, phi + Math.PI]));

// 侧舱壳上的三道散热缝和一颗指示灯，同样贴着壳面摆
export const onShell = (r: number, phi: number, z: number) => ({ position: [r * Math.sin(phi), -r * Math.cos(phi), z], 'rotation-z': phi - Math.PI / 2 });
export const VENTS = [0.1, 0.3, 0.5].map((d) => onShell(0.456, Math.PI / 2 + d, 0.62));

export const WINGS = {
  fore: { ...makeWing(3.5, 0.6), label: '前', z: 1.98, sweep: -0.1, lift: 1.15, zOut: 0.55, phase: 0 },
  hind: { ...makeWing(3.25, 0.74), label: '后', z: 1.36, sweep: 0.17, lift: 0.6, zOut: -0.65, phase: 1.3 },
};

// 腹部十节：一节比一节细，微微下垂
export const SEGMENTS: { i: number; len: number; r0: number; r1: number; pitch: number; joint: Vec3; center: Vec3 }[] = [];
export const TAIL = { y: 0, z: 0.72 };
for (let i = 0; i < 10; i++) {
  const len = 0.54 - i * 0.018, r0 = 0.25 - i * 0.017, r1 = r0 - 0.017, pitch = 0.02 * (i + 1);
  const dy = -Math.sin(pitch) * len, dz = -Math.cos(pitch) * len;
  SEGMENTS.push({ i, len, r0, r1, pitch, joint: [0, TAIL.y, TAIL.z], center: [0, TAIL.y + dy / 2, TAIL.z + dz / 2] });
  TAIL.y += dy;
  TAIL.z += dz;
}

export const UP = new THREE.Vector3(0, 1, 0);
/** 右眼看的方向 */
export const GAZE = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0.6, 0.25, 0.76).normalize()).toArray();

/** 三对足：各在机身的哪一段、朝哪边撇 */
export const LEGS = [
  { key: 'f', label: '前', z: 2.02, yaw: -0.55 },
  { key: 'm', label: '中', z: 1.6, yaw: 0 },
  { key: 'r', label: '后', z: 1.18, yaw: 0.55 },
];
/** 一条足的四个关节 */
export const HIP: Vec3 = [0, 0, 0], KNEE: Vec3 = [0.4, -0.16, 0], ANKLE: Vec3 = [0.56, -0.7, 0], CLAW: Vec3 = [0.68, -0.8, 0];

/** 拆开后相邻两节腹节之间的空当 */
export const GAP = 0.42;
/** 悬停高度：拆开后最低的足尖也离台面有一段 */
export const LIFT = 3.1;
