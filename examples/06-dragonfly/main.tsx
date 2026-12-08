// 机械蜻蜓：七十来个零件。每个零件只声明"装好时在哪、拆开时去哪"，过程交给 <Motion>。
// 拆分程度是 store 里的一个数（0 装好，1 拆开）；页面上的滑块、按钮和 3D 场景共用它。
// 外观是废土：掉漆生锈的钢板、蒙尘的玻璃、干裂的地。贴图全部现画；没有会发光的零件，也没有后期。
import * as THREE from 'three';
import { createRoot, createStore, useEffect, useFrame, useRef, useThree } from 'qi3d';
import { Box, Cone, Cylinder, Float, Html, Motion, OrbitControls, Sphere, Spin, Studio, Torus, useCursor } from 'qi3d/kit';
import type { NodeProps, QiNode } from 'qi3d';

type G = CanvasRenderingContext2D;
type Vec3 = [number, number, number];
type Rig = {
  explode: number; // 现在拆到几成：0 装好，1 拆开
  target: number; // 要拆到几成
  flap: boolean;
  turn: boolean;
  hovered: string | null;
  pulled: Record<string, boolean>; // 单独拔出来的零件
};

const useRig = createStore<Rig>(() => ({ explode: 1, target: 1, flap: true, turn: true, hovered: null, pulled: {} }));

const HAZE = '#b3a58c'; // 沙尘天：天、雾、地平线都是这一个颜色

// ---------- 贴图：全部现画，不带图片文件 ----------
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // 固定种子：每次打开长得一样
const gray = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
function paint(size: number | [number, number], draw: (g: G, w: number, h: number) => void, { repeat, color = false }: { repeat?: [number, number]; color?: boolean } = {}) {
  const c = document.createElement('canvas');
  [c.width, c.height] = Array.isArray(size) ? size : [size, size];
  const g = c.getContext('2d')!;
  g.fillStyle = color ? '#000' : gray(150);
  g.fillRect(0, 0, c.width, c.height);
  draw(g, c.width, c.height);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(...repeat);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const stroke = (g: G, ...p: number[]) => {
  g.beginPath();
  g.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.stroke();
};
const dot = (g: G, x: number, y: number, r: number) => {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};
/** 边缘化开的一团。v 是灰度，或者 'r,g,b' */
const blot = (g: G, x: number, y: number, r: number, v: number | string, a: number) => {
  const k = g.createRadialGradient(x, y, 0, x, y, r);
  const rgb = typeof v === 'number' ? `${v},${v},${v}` : v;
  k.addColorStop(0, `rgba(${rgb},${a})`);
  k.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = k;
  g.fillRect(x - r, y - r, r * 2, r * 2);
};

const RUST = '103,69,49', DARK_RUST = '62,44,36';
/** 一片带棱角的碎片：绕一圈取几个半径不齐的点。漆是一片片崩掉的，不是圆的 */
const flake = (g: G, x: number, y: number, r: number, grow = 0) => {
  g.beginPath();
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + rnd() * 0.5, d = r * (0.4 + rnd() * 0.8) + grow;
    g.lineTo(x + Math.cos(a) * d * 1.5, y + Math.sin(a) * d);
  }
  g.fill();
};
/** 掉了一块漆：底下先渗一圈锈水；同一个形状画两遍，大一圈的是翘起来的漆边，里面是锈 */
const chip = (g: G, x: number, y: number, r: number) => {
  blot(g, x, y, r * 2.4, RUST, 0.3);
  const keep = seed;
  g.fillStyle = 'rgba(205,196,176,0.6)';
  flake(g, x, y, r, 1.3);
  seed = keep; // 倒回随机数，第二遍才是同一个形状
  g.fillStyle = `rgb(${RUST})`;
  flake(g, x, y, r);
  blot(g, x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r * 0.5, r * 0.7, DARK_RUST, 0.7);
};
/** 一滩锈迹：几团软边的叠在一起 */
const stain = (g: G, x: number, y: number, r: number) => {
  for (let k = 0; k < 6; k++) blot(g, x + (rnd() - 0.5) * r * 2, y + (rnd() - 0.5) * r, r * (0.4 + rnd() * 0.7), rnd() < 0.6 ? RUST : DARK_RUST, 0.2 + rnd() * 0.3);
};
/** 颜色：一层漆，晒得深浅不匀，顺着气流淌着脏，一块块掉了露出锈，再蹭上划痕 */
const chipped = (base: string) => paint(512, (g, s) => {
  g.fillStyle = base;
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 60; i++) blot(g, rnd() * s, rnd() * s, 40 + rnd() * 120, rnd() < 0.35 ? 255 : 0, 0.09);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(48,36,24,${0.05 + rnd() * 0.1})`;
    g.fillRect(rnd() * s, rnd() * s, 2 + rnd() * 7, 40 + rnd() * 180);
  }
  for (let i = 0; i < 70; i++) chip(g, rnd() * s, rnd() * s, 2.5 + rnd() ** 3 * 30);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = rnd() < 0.5 ? 'rgba(225,216,198,0.4)' : 'rgba(60,40,26,0.4)';
    g.lineWidth = 0.6 + rnd();
    const x = rnd() * s, y = rnd() * s, a = rnd() * 7, l = 10 + rnd() * 60;
    stroke(g, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
}, { color: true });

const T = {
  // 粗糙度：一团团污渍 + 细划痕，金属才不像塑料
  worn: paint(512, (g, s) => {
    for (let i = 0; i < 260; i++) blot(g, rnd() * s, rnd() * s, 10 + rnd() * 70, 90 + rnd() * 150, 0.16);
    for (let i = 0; i < 180; i++) {
      g.strokeStyle = gray(200 + rnd() * 55, 0.5);
      g.lineWidth = 0.6 + rnd();
      const x = rnd() * s, y = rnd() * s, a = rnd() * 7, l = 10 + rnd() * 70;
      stroke(g, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l);
    }
  }),
  // 粗糙度：一道道细丝，拉丝钢
  brushed: paint(256, (g, s) => {
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = gray(60 + rnd() * 195, 0.22);
      g.fillRect(rnd() * s - 40, rnd() * s, 30 + rnd() * 160, 1);
    }
  }, { repeat: [1, 3] }),
  // 凹凸：钣金接缝（凹）、检修口、铆钉（凸）
  panels: paint(512, (g, s) => {
    g.strokeStyle = gray(18);
    g.lineWidth = 3;
    const xs = [0.03, 0.37, 0.71], ys = [0.3, 0.62, 0.87];
    for (const x of xs) stroke(g, x * s, 0, x * s, s);
    for (const y of ys) stroke(g, 0, y * s, s, y * s);
    g.strokeRect(0.43 * s, 0.37 * s, 0.2 * s, 0.18 * s);
    g.fillStyle = gray(235);
    for (const x of xs) for (let y = 0.04; y < 1; y += 0.08) dot(g, x * s + 9, y * s, 2.6);
    for (const y of ys) for (let x = 0.07; x < 1; x += 0.08) dot(g, x * s, y * s + 9, 2.6);
  }),
  // 凹凸：错开排的小鼓包，复眼的一格格
  facets: paint(64, (g, s) => {
    g.fillStyle = '#fff';
    dot(g, s * 0.25, s * 0.25, s * 0.2);
    dot(g, s * 0.75, s * 0.75, s * 0.2);
  }, { repeat: [50, 50] }),
  khaki: chipped('#857f63'),
  oxide: chipped('#7d4435'),
  // 颜色：整块锈透的钢
  rust: paint(512, (g, s) => {
    g.fillStyle = '#5c4232';
    g.fillRect(0, 0, s, s);
    const tones = ['116,73,47', '68,48,42', '128,88,58', '53,42,37', '102,72,58'];
    for (let i = 0; i < 700; i++) blot(g, rnd() * s, rnd() * s, 4 + rnd() * 26, tones[rnd() * tones.length | 0], 0.2 + rnd() * 0.35);
    for (let i = 0; i < 5000; i++) {
      g.fillStyle = gray(rnd() < 0.5 ? 30 : 200, 0.16);
      g.fillRect(rnd() * s, rnd() * s, 1.5, 1.5);
    }
  }, { color: true }),
  // 颜色：起降台的台面。拼板缝、褪色的警示环、准线、编号，上面再盖锈和灰
  pad: paint(1024, (g, s) => {
    const c = s / 2;
    g.fillStyle = '#6d675c';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 160; i++) blot(g, rnd() * s, rnd() * s, 20 + rnd() * 90, rnd() < 0.6 ? 30 : 215, 0.09);
    g.strokeStyle = 'rgba(34,29,24,0.8)';
    g.lineWidth = 3;
    for (let k = 1; k < 5; k++) {
      stroke(g, (k * s) / 5, 0, (k * s) / 5, s);
      stroke(g, 0, (k * s) / 5, s, (k * s) / 5);
    }
    g.lineWidth = s * 0.035; // 警示环：一段黄一段黑
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      g.strokeStyle = k % 2 ? '#2f2a24' : '#a98b3c';
      g.beginPath();
      g.arc(c, c, c * 0.9, a, a + Math.PI / 24 + 0.002);
      g.stroke();
    }
    g.strokeStyle = g.fillStyle = 'rgba(216,207,188,0.78)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(c, c, c * 0.42, 0, 7);
    g.stroke();
    g.lineWidth = 4;
    for (let k = 0; k < 4; k++) {
      const x = Math.cos((k / 4) * Math.PI * 2) * c, y = Math.sin((k / 4) * Math.PI * 2) * c;
      stroke(g, c + x * 0.3, c + y * 0.3, c + x * 0.54, c + y * 0.54);
    }
    g.font = `900 ${s * 0.12}px Impact, "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    g.fillText('06', c, c + s * 0.36); // 画布下方是朝镜头的一侧，字是正的
    for (let i = 0; i < 70; i++) stain(g, rnd() * s, rnd() * s, 8 + rnd() ** 3 * 70);
    for (let i = 0; i < 8; i++) blot(g, c + (rnd() - 0.5) * s * 0.6, c + (rnd() - 0.5) * s * 0.6, 30 + rnd() * 70, 20, 0.3); // 漏的油
    for (let i = 0; i < 60; i++) blot(g, rnd() * s, rnd() * s, 40 + rnd() * 120, 190, 0.12); // 落的灰
  }, { color: true }),
  // 颜色兼凹凸：龟裂的干地。抖动过的格点连成网，每条边怎么折也按格点存，所以上下左右接得上，可以平铺
  earth: paint(1024, (g, s) => {
    g.fillStyle = '#8a7a61';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) blot(g, rnd() * s, rnd() * s, 30 + rnd() * 110, rnd() < 0.5 ? 255 : 0, 0.06);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = gray(rnd() < 0.5 ? 40 : 235, 0.16);
      g.fillRect(rnd() * s, rnd() * s, 2, 2);
    }
    const n = 9, cell = s / n;
    const table = () => Array.from({ length: n * n }, () => [rnd() - 0.5, rnd() - 0.5, rnd()]);
    const jitter = table(), bends = [table(), table()];
    const pick = (t: number[][], i: number, j: number) => t[((j + n) % n) * n + ((i + n) % n)];
    const node = (i: number, j: number) => [i * cell + pick(jitter, i, j)[0] * cell * 0.75, j * cell + pick(jitter, i, j)[1] * cell * 0.75];
    g.strokeStyle = 'rgba(44,34,24,0.85)';
    g.lineJoin = 'round';
    for (let j = -1; j <= n; j++) {
      for (let i = -1; i <= n; i++) {
        const a = node(i, j);
        [node(i + 1, j), node(i, j + 1)].forEach((b, k) => {
          const [bx, by, w] = pick(bends[k], i, j);
          g.lineWidth = 1.5 + w * 4;
          stroke(g, ...a, (a[0] + b[0]) / 2 + bx * cell * 0.3, (a[1] + b[1]) / 2 + by * cell * 0.3, ...b); // 中间折一下，裂缝才不是直的
        });
      }
    }
  }, { repeat: [12, 12], color: true }),
  // 远景：一圈残楼。后排淡、前排深；楼顶塌了、有的歪着、有的只剩骨架；近处几道沙丘，脚下化进沙尘里
  ruins: paint([2048, 512], (g, w, h) => {
    g.fillStyle = HAZE;
    g.fillRect(0, 0, w, h);
    const row = (tall: number, color: string) => {
      for (let x = 0; x < w;) {
        const bw = 16 + rnd() * 56, bh = (0.06 + rnd() ** 2 * tall) * h, top = () => -bh * (0.62 + rnd() * 0.38);
        g.save();
        g.translate(x + bw / 2, h);
        g.rotate((rnd() - 0.5) * 0.12);
        g.fillStyle = g.strokeStyle = color;
        if (rnd() < 0.22) {
          g.lineWidth = 2; // 只剩骨架：几根立柱、几道横梁
          for (let k = 0; k <= 3; k++) stroke(g, -bw / 2 + (k * bw) / 3, 0, -bw / 2 + (k * bw) / 3, top());
          for (let y = bh * 0.15; y < bh * 0.6; y += 10 + rnd() * 12) stroke(g, -bw / 2, -y, bw / 2, -y);
        } else {
          g.beginPath(); // 楼体：顶上咬掉几口
          g.moveTo(-bw / 2, 0);
          for (let k = 0; k <= 5; k++) g.lineTo(-bw / 2 + (k * bw) / 5, top());
          g.lineTo(bw / 2, 0);
          g.fill();
          g.fillStyle = HAZE; // 打穿的窗洞，透出后面的天
          for (let y = bh * 0.2; y < bh * 0.6; y += 9) for (let wx = -bw / 2 + 4; wx < bw / 2 - 6; wx += 7) if (rnd() < 0.12) g.fillRect(wx, -y, 3, 4);
        }
        g.restore();
        x += bw * (0.6 + rnd() * 1.6);
      }
    };
    row(0.7, '#a69983');
    row(0.4, '#93876f');
    g.fillStyle = '#9d8f77';
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.93 - 0.03 * Math.sin((x / w) * Math.PI * 6) - 0.02 * Math.sin((x / w) * Math.PI * 22)));
    g.lineTo(w, h);
    g.fill();
    const dust = g.createLinearGradient(0, h * 0.7, 0, h);
    dust.addColorStop(0, 'rgba(179,165,140,0)');
    dust.addColorStop(1, HAZE);
    g.fillStyle = dust;
    g.fillRect(0, h * 0.7, w, h * 0.3);
  }, { repeat: [4, 1], color: true }), // 绕一圈重复 4 次，像素才是方的
};

// ---------- 材质：全场共用这几份，没有一样会发光 ----------
const both = { side: THREE.DoubleSide };
const metal = (color: string, roughness: number, extra?: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, ...extra });
// 刷过漆的钢板：漆不反光，露出来的是锈，所以金属度压得很低
const painted = (map: THREE.Texture, extra?: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ map, metalness: 0.2, roughness: 1, roughnessMap: T.worn, ...extra });
const M = {
  plate: painted(T.khaki, { bumpMap: T.panels, bumpScale: 3, ...both }), // 机身：褪色的卡其漆，接缝和铆钉是凹凸贴图
  oxide: painted(T.oxide, both), // 背甲和翅痣：铁红漆
  rusted: painted(T.rust, { metalness: 0.5 }), // 腹节和台座：整块锈透
  gunmetal: metal('#57534b', 0.8, { roughnessMap: T.worn }),
  gunmetalShell: metal('#57534b', 0.8, { roughnessMap: T.worn, ...both }),
  liner: metal('#3b3832', 0.9, { roughnessMap: T.worn, ...both }), // 舱壳里面、散热缝
  steel: metal('#a39f95', 0.6, { roughnessMap: T.brushed }), // 常动的杆件磨得发亮，没锈
  bare: metal('#b5b0a4', 0.42, { roughnessMap: T.worn }), // 关节和环：磨光的钢
  brass: metal('#857048', 0.65, { roughnessMap: T.worn, ...both }),
  copper: metal('#7d5a45', 0.6, { roughnessMap: T.worn }),
  // 复眼：蒙尘的琥珀玻璃，一格格是凹凸贴图
  eye: new THREE.MeshPhysicalMaterial({ color: '#4a3319', roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.35, bumpMap: T.facets, bumpScale: 2 }),
  glass: new THREE.MeshStandardMaterial({ color: '#191715', roughness: 0.15 }), // 镜头
  lamp: new THREE.MeshStandardMaterial({ color: '#6a2a20', roughness: 0.3 }), // 指示灯：红玻璃，早就不亮了
  // 翼膜：发黄的半透明薄片，脏的深浅在顶点颜色上（翅根深、翅尖晒得发白）
  film: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.4, roughness: 0.45, depthWrite: false, ...both }),
  vein: new THREE.LineBasicMaterial({ color: '#2e261c' }),
  pad: new THREE.MeshStandardMaterial({ map: T.pad, metalness: 0.3, roughness: 1, roughnessMap: T.worn }),
  ground: new THREE.MeshStandardMaterial({ map: T.earth, bumpMap: T.earth, bumpScale: 4, roughness: 1 }),
  ruins: new THREE.MeshBasicMaterial({ map: T.ruins, side: THREE.BackSide, fog: false }),
};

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

const G = {
  shell: half(THORAX, 0.07, Math.PI - 0.14),
  collar: half([[0.403, 1.29], [0.386, 1.335]], 0.07, Math.PI - 0.14), // 贴在壳面外一点的一圈黄铜箍
  dorsal: half(PLATE, Math.PI - 0.52, 1.04),
  belly: half(PLATE.map(([r, y]) => [r - 0.02, y]), -0.42, 0.84),
  gearBig: gearGeometry(16, 0.25),
  gearSmall: gearGeometry(9, 0.145),
};
// 侧舱壳上的六角螺栓：沿壳的上下两条边各三颗。[x, y, z, 绕 z 的转角]
const BOLTS = [0.62, Math.PI - 0.7].flatMap((phi) => [[0.435, 0.45], [0.465, 0.85], [0.415, 1.25]]
  .map(([r, z]) => [r * Math.sin(phi), -r * Math.cos(phi), z, phi + Math.PI]));

// 侧舱壳上的三道散热缝和一颗指示灯，同样贴着壳面摆
const onShell = (r: number, phi: number, z: number) => ({ position: [r * Math.sin(phi), -r * Math.cos(phi), z], 'rotation-z': phi - Math.PI / 2 });
const VENTS = [0.1, 0.3, 0.5].map((d) => onShell(0.456, Math.PI / 2 + d, 0.62));

const WINGS = {
  fore: { ...makeWing(3.5, 0.6), label: '前', z: 1.98, sweep: -0.1, lift: 1.15, zOut: 0.55, phase: 0 },
  hind: { ...makeWing(3.25, 0.74), label: '后', z: 1.36, sweep: 0.17, lift: 0.6, zOut: -0.65, phase: 1.3 },
};

// 腹部十节：一节比一节细，微微下垂
const SEGMENTS: { i: number; len: number; r0: number; r1: number; pitch: number; joint: Vec3; center: Vec3 }[] = [];
const TAIL = { y: 0, z: 0.72 };
for (let i = 0; i < 10; i++) {
  const len = 0.54 - i * 0.018, r0 = 0.25 - i * 0.017, r1 = r0 - 0.017, pitch = 0.02 * (i + 1);
  const dy = -Math.sin(pitch) * len, dz = -Math.cos(pitch) * len;
  SEGMENTS.push({ i, len, r0, r1, pitch, joint: [0, TAIL.y, TAIL.z], center: [0, TAIL.y + dy / 2, TAIL.z + dz / 2] });
  TAIL.y += dy;
  TAIL.z += dz;
}

// ---------- 小零件 ----------
const UP = new THREE.Vector3(0, 1, 0);
const GAZE = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0.6, 0.25, 0.76).normalize()).toArray(); // 右眼看的方向
/** 两点之间架一根杆 */
type StrutProps = { from: Vec3; to: Vec3; radius?: number; tip?: number; material: THREE.Material };

function Strut({ from, to, radius = 0.03, tip = radius, material }: StrutProps) {
  const a = new THREE.Vector3(...from), dir = new THREE.Vector3(...to).sub(a);
  const length = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  return <Cylinder args={[tip, radius, length, 10]} position={a.addScaledVector(dir, 0.5).toArray()} quaternion={q.toArray()} material={material} />;
}

/** 左右对称的零件只写右边那份，左边镜像出来 */
const Sides = ({ children }: { children: (side: number) => QiNode }) => [1, -1].map((side) => <group key={side} scale-x={side}>{children(side)}</group>);
const sd = (side: number) => (side > 0 ? '右' : '左');

// ---------- 零件：装好的位置 + 拆开的去向 ----------
const MAX_DELAY = 0.5;
const ease = (x: number) => x * x * (3 - 2 * x);
// 每个零件有自己的起步时刻：外层的先走、里层的后走；收回来时顺序自然反过来
const localT = (t: number, delay: number) => ease(Math.min(1, Math.max(0, (t - delay) / (1 - MAX_DELAY))));
const PARTS = new Set<string>();

type PartProps = {
  id: string;
  name: string;
  at?: Vec3; rot?: Vec3; // 装好时的位置和朝向
  out?: Vec3; twist?: Vec3; // 拆开时再挪多少、转多少
  delay?: number;
  tag?: number | Vec3; // 名牌挂多高，或者挂在哪
  children?: QiNode;
};

function Part({ id, name, at = [0, 0, 0], rot = [0, 0, 0], out = [0, 0, 0], twist = [0, 0, 0], delay = 0, tag = 0.45, children }: PartProps) {
  PARTS.add(id);
  const t = useRig((s) => (s.pulled[id] ? 1 : localT(s.explode, delay)));
  const hovered = useRig((s) => s.hovered === id);
  useCursor(hovered);
  return (
    <Motion
      position={[at[0] + out[0] * t, at[1] + out[1] * t, at[2] + out[2] * t]}
      rotation={[rot[0] + twist[0] * t, rot[1] + twist[1] * t, rot[2] + twist[2] * t]}
      scale={hovered ? 1.06 : 1}
      stiffness={9}
    >
      <group
        onPointerOver={(e) => {
          e.stopPropagation();
          useRig.setState({ hovered: id });
        }}
        onPointerOut={() => {
          if (useRig.getState().hovered === id) useRig.setState({ hovered: null });
        }}
        onClick={(e) => {
          e.stopPropagation(); // 点一下单独拔出来，再点一下装回去
          useRig.setState((s) => ({ pulled: { ...s.pulled, [id]: !s.pulled[id] } }));
        }}
      >
        {children}
      </group>
      {hovered && <Html position={Array.isArray(tag) ? tag : [0, tag, 0]} className="bubble" text={name} />}
    </Motion>
  );
}

// ---------- 头 ----------
function Head() {
  return (
    <>
      <Part id="neck" name="颈环" at={[0, 0, 2.38]} out={[0, 0, 0.6]} delay={0.22} tag={0.35}>
        <Cylinder args={[0.13, 0.16, 0.22, 20]} rotation-x={Math.PI / 2} material={M.steel} />
        <Torus args={[0.17, 0.03, 10, 28]} material={M.bare} />
      </Part>
      <Part id="skull" name="颅壳" at={[0, 0.03, 2.72]} out={[0, 0, 1.15]} delay={0.14}>
        <Sphere args={[0.3, 32, 20]} scale={[1, 0.84, 0.9]} material={M.plate} />
        <Box args={[0.05, 0.02, 0.26]} position={[0, 0.245, 0.04]} rotation-x={-0.2} material={M.steel} />
      </Part>
      <Sides>
        {(side) => (
          <Part id={`eye${side}`} name={`${sd(side)}复眼`} at={[0.26, 0.09, 2.84]} out={[0.8, 0.28, 1.3]} delay={0.05} tag={0.5}>
            {/* 贴图上的小格在球的极点会挤成一团：把极点转到朝外前方，盖上一颗镜头 */}
            <group quaternion={GAZE}>
              <Sphere args={[0.33, 48, 32]} material={M.eye} />
              <Cylinder args={[0.05, 0.062, 0.03, 24]} position-y={0.324} material={M.gunmetal} />
              <Sphere args={[0.026, 16, 12]} position-y={0.334} material={M.glass} />
            </group>
          </Part>
        )}
      </Sides>
      <Part id="jaw" name="口器" at={[0, -0.17, 2.95]} out={[0, -0.45, 1.7]} delay={0.02} tag={0.3}>
        <Sides>
          {() => <Cone args={[0.045, 0.26, 6]} position={[0.08, 0, 0.08]} rotation={[Math.PI / 2, 0, -0.25]} material={M.steel} />}
        </Sides>
        <Box args={[0.2, 0.05, 0.1]} position={[0, 0.02, -0.06]} material={M.gunmetal} />
      </Part>
      <Part id="antenna" name="触角传感器" at={[0, 0.26, 2.86]} out={[0, 0.75, 1.5]} delay={0}>
        <Sides>
          {() => (
            <>
              <Strut from={[0.07, 0, 0]} to={[0.2, 0.3, 0.32]} radius={0.014} tip={0.006} material={M.steel} />
              <Sphere args={[0.024, 10, 8]} position={[0.2, 0.3, 0.32]} material={M.brass} />
            </>
          )}
        </Sides>
      </Part>
    </>
  );
}

// ---------- 胸腔：壳、主梁、动力核心、齿轮、连杆 ----------
function Gear({ geometry, speed, ...props }: { geometry: THREE.BufferGeometry; speed: number } & NodeProps<typeof THREE.Group>) {
  const ref = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    ref.current.rotation.z += dt * speed * (1.15 - useRig.getState().explode); // 拆开后慢下来
  });
  return (
    <group {...props} rotation-y={Math.PI / 2}>
      <mesh ref={ref} geometry={geometry} material={M.brass} castShadow />
    </group>
  );
}

function Thorax() {
  return (
    <>
      <Part id="spine" name="主梁" at={[0, 0.02, 1.52]} delay={0.5} tag={0.3}>
        <Box args={[0.1, 0.1, 1.5]} material={M.steel} />
        {[-0.52, 0.52].map((z) => <Box key={z} args={[0.36, 0.035, 0.06]} position={[0, 0, z]} material={M.gunmetal} />)}
        {[[-0.45, 0.36], [0.05, 0.4], [0.5, 0.33]].map(([z, r]) => <Torus key={z} args={[r, 0.014, 8, 48]} position={[0, -0.02, z]} material={M.gunmetal} />)}
      </Part>
      <Part id="core" name="动力核心" at={[0, 0.02, 1.52]} out={[0, 0.25, 0]} delay={0.46} tag={0.5}>
        <Sphere args={[0.17, 32, 20]} material={M.copper} />
        <Spin speed={[0.7, 1.1, 0]}>
          <Torus args={[0.26, 0.014, 8, 48]} material={M.brass} castShadow={false} />
          <Torus args={[0.26, 0.014, 8, 48]} rotation-x={Math.PI / 2} material={M.brass} castShadow={false} />
          <Torus args={[0.26, 0.014, 8, 48]} rotation-y={Math.PI / 2} material={M.brass} castShadow={false} />
        </Spin>
      </Part>
      <Part id="dorsal" name="背甲" at={[0, 0, 0.72]} out={[0, 1.45, 0]} delay={0.34} tag={0.75}>
        <mesh geometry={G.dorsal} material={M.oxide} rotation-x={Math.PI / 2} castShadow />
      </Part>
      <Part id="belly" name="腹甲" at={[0, 0, 0.72]} out={[0, -0.85, 0]} delay={0.36} tag={0.2}>
        <mesh geometry={G.belly} material={M.gunmetalShell} rotation-x={Math.PI / 2} castShadow />
      </Part>
      <Sides>
        {(side) => (
          <>
            <Part id={`shell${side}`} name={`${sd(side)}侧舱壳`} at={[0, 0, 0.72]} out={[1.4, 0, 0]} delay={0.3} tag={0.7}>
              <mesh geometry={G.shell} material={M.plate} rotation-x={Math.PI / 2} castShadow receiveShadow />
              <mesh geometry={G.shell} material={M.liner} rotation-x={Math.PI / 2} scale={0.97} position={[0, 0, 0.025]} />
              <mesh geometry={G.collar} material={M.brass} rotation-x={Math.PI / 2} />
              {VENTS.map((v, i) => <Box key={i} args={[0.02, 0.032, 0.36]} {...v} material={M.liner} castShadow={false} />)}
              <Sphere args={[0.026, 12, 8]} {...onShell(0.405, Math.PI / 2 + 0.3, 1.3)} material={M.lamp} castShadow={false} />
            </Part>
            {/* 螺栓比壳先走、走得更远 */}
            <Part id={`bolts${side}`} name={`${sd(side)}舱壳螺栓`} at={[0, 0, 0.72]} out={[2.4, 0, 0]} delay={0.2} tag={0.7}>
              {BOLTS.map(([x, y, z, turn]) => (
                <Cylinder key={`${y}${z}`} args={[0.03, 0.03, 0.035, 6]} position={[x, y, z]} rotation-z={turn} material={M.bare} />
              ))}
            </Part>
            <Part id={`gears${side}`} name={`${sd(side)}齿轮组`} at={[0.21, -0.03, 1.2]} out={[0.72, -0.12, 0]} delay={0.42} tag={0.4}>
              <Gear geometry={G.gearBig} speed={1.6} />
              <Gear geometry={G.gearSmall} speed={(-1.6 * 16) / 9} position={[0, 0.06, 0.385]} />
              <Cylinder args={[0.03, 0.03, 0.2, 12]} rotation-z={Math.PI / 2} position={[-0.08, 0, 0]} material={M.steel} />
            </Part>
            <Part id={`rod${side}`} name={`${sd(side)}翼驱动连杆`} at={[0.08, 0.1, 1.67]} out={[0.42, 0.8, 0]} delay={0.38} tag={0.35}>
              {[0.3, -0.31].map((z) => (
                <group key={z}>
                  <Strut from={[0, 0, z]} to={[0.27, 0.19, z]} radius={0.02} material={M.steel} />
                  <Strut from={[0, 0, z]} to={[0.13, 0.09, z]} radius={0.034} material={M.gunmetal} />
                </group>
              ))}
            </Part>
          </>
        )}
      </Sides>
    </>
  );
}

// ---------- 翅：伺服 + 翼膜 + 翅脉 + 翼梁 ----------
function Wing({ side, pair }: { side: number; pair: keyof typeof WINGS }) {
  const w = WINGS[pair];
  const flap = useRef<THREE.Group>(null!);
  const power = useRef(0);
  useFrame(({ clock }) => {
    const { flap: on, explode } = useRig.getState();
    // 每帧都在变的量不进 state，直接改对象
    power.current += ((on ? Math.max(0, 1 - explode * 6) : 0) - power.current) * 0.08;
    flap.current.rotation.z = 0.06 + Math.sin(clock.elapsedTime * 38 + w.phase) * 0.34 * power.current;
  });
  const who = `${sd(side)}${w.label}`, id = `wing-${pair}${side}`;
  const ribs = [0.22, 0.45, 0.68, 0.88].map((f) => f * w.L);
  const mid: Vec3 = [w.L * 0.5, 0, -0.12]; // 名牌挂在翼展中段，别都挤在翅根
  return (
    <>
      <Part id={`${id}-servo`} name={`${who}翼伺服`} at={[0.36, 0.28, w.z]} out={[0.85, 0.75, w.zOut * 0.35]} delay={0.26} tag={0.3}>
        <Box args={[0.2, 0.13, 0.26]} material={M.gunmetal} />
        <Cylinder args={[0.055, 0.055, 0.32, 16]} rotation-x={Math.PI / 2} position={[0.09, 0.03, 0]} material={M.bare} />
      </Part>
      <Part id={id} name={`${who}翼`} at={[0.45, 0.31, w.z]} rot={[0, w.sweep, 0]} out={[1.9, w.lift, w.zOut]} delay={0} tag={0.4}>
        <group ref={flap}>
          {/* 翅膀的二维坐标系平放下来：u → 翼展方向，v → 机头方向 */}
          <group rotation-x={Math.PI / 2}>
            <Part id={`${id}-film`} name={`${who}翼膜`} tag={mid}>
              <mesh geometry={w.film} material={M.film} />
            </Part>
            <Part id={`${id}-veins`} name={`${who}翅脉`} out={[0, 0, -0.24]} delay={0.04} tag={mid}>
              <lineSegments geometry={w.lattice} material={M.vein} />
            </Part>
            <Part id={`${id}-spar`} name={`${who}翼梁`} out={[0, 0, -0.5]} delay={0.08} tag={mid}>
              <Strut from={[0, 0.05, 0]} to={[w.L, 0.01, 0]} radius={0.018} tip={0.005} material={M.steel} />
              {ribs.map((u) => {
                const [lead, trail] = w.chord(u);
                return <Strut key={u} from={[u, lead, 0]} to={[u - 0.07, trail, 0]} radius={0.009} tip={0.005} material={M.steel} />;
              })}
              <Box args={[0.3, 0.075, 0.014]} position={[w.L * 0.86, 0.045, 0]} material={M.oxide} castShadow={false} />
            </Part>
          </group>
        </group>
      </Part>
    </>
  );
}

// ---------- 足 ----------
const LEGS = [
  { key: 'f', label: '前', z: 2.02, yaw: -0.55 },
  { key: 'm', label: '中', z: 1.6, yaw: 0 },
  { key: 'r', label: '后', z: 1.18, yaw: 0.55 },
];
const HIP: Vec3 = [0, 0, 0], KNEE: Vec3 = [0.4, -0.16, 0], ANKLE: Vec3 = [0.56, -0.7, 0], CLAW: Vec3 = [0.68, -0.8, 0];

function Leg({ side, leg }: { side: number; leg: (typeof LEGS)[number] }) {
  const who = `${sd(side)}${leg.label}足`, id = `leg-${leg.key}${side}`;
  return (
    <Part id={id} name={who} at={[0.2, -0.3, leg.z]} rot={[0, leg.yaw, 0]} out={[0.85, -1.05, (leg.z - 1.6) * 1.4]} delay={0.1} tag={0.25}>
      <Sphere args={[0.065, 20, 14]} material={M.bare} />
      <Strut from={HIP} to={KNEE} radius={0.032} tip={0.026} material={M.steel} />
      <Part id={`${id}-shin`} name={`${who}胫节`} out={[0.2, -0.42, 0]} delay={0.02} tag={0}>
        <Sphere args={[0.048, 20, 14]} position={KNEE} material={M.bare} />
        <Strut from={KNEE} to={ANKLE} radius={0.024} tip={0.016} material={M.gunmetal} />
        <Strut from={ANKLE} to={CLAW} radius={0.016} tip={0.002} material={M.steel} />
      </Part>
    </Part>
  );
}

// ---------- 腹 ----------
const GAP = 0.42; // 拆开后相邻两节之间的空当

function Abdomen() {
  return (
    <>
      {SEGMENTS.map(({ i, len, r0, r1, pitch, joint, center }) => (
        <group key={i}>
          <Part id={`ring${i}`} name={`第 ${i + 1} 节关节环`} at={joint} rot={[-pitch, 0, 0]} out={[0, 0, -GAP * (i + 1) + GAP / 2]} delay={0.08 + i * 0.035} tag={r0 + 0.2}>
            <Torus args={[r0 * 1.02, 0.028, 12, 48]} material={M.bare} />
          </Part>
          {/* 这一节自己的坐标系：+Y 指向尾端，+Z 朝上 */}
          <Part id={`seg${i}`} name={`腹部第 ${i + 1} 节`} at={center} rot={[-(Math.PI / 2 + pitch), 0, 0]} out={[0, 0, -GAP * (i + 1)]} delay={0.1 + i * 0.035} tag={0}>
            <Cylinder args={[r1, r0, len * 0.9, 24]} material={M.rusted} />
            {/* 每节一道黄铜箍 */}
            <Cylinder args={[r1 * 1.05 + 0.008, r0 * 1.02 + 0.004, 0.02, 32]} position={[0, -len * 0.2, 0]} material={M.brass} />
            <Box args={[0.05, len * 0.5, 0.035]} position={[0, 0, (r0 + r1) / 2 + 0.008]} material={M.steel} />
            <Sides>{() => <Box args={[0.03, len * 0.3, 0.07]} position={[(r0 + r1) / 2, len * 0.12, 0]} material={M.liner} />}</Sides>
          </Part>
        </group>
      ))}
      <Part id="tail" name="尾须与尾灯" at={[0, TAIL.y, TAIL.z]} out={[0, 0, -GAP * 11]} delay={0.46} tag={0.3}>
        <Sphere args={[0.06, 16, 12]} material={M.lamp} />
        <Sides>{() => <Strut from={[0.03, 0, 0]} to={[0.12, 0.02, -0.34]} radius={0.022} tip={0.004} material={M.steel} />}</Sides>
      </Part>
    </>
  );
}

const LIFT = 3.1; // 悬停高度：拆开后最低的足尖也离台面有一段

function Dragonfly() {
  return (
    <Float position={[0, LIFT, 0.4]} amplitude={0.09} speed={1.1} tilt={0.02}>
      <Head />
      <Thorax />
      <Sides>
        {(side) => (
          <>
            <Wing side={side} pair="fore" />
            <Wing side={side} pair="hind" />
            {LEGS.map((leg) => <Leg key={leg.key} side={side} leg={leg} />)}
          </>
        )}
      </Sides>
      <Abdomen />
    </Float>
  );
}

// ---------- 台面、远景、镜头 ----------
function Deck() {
  return (
    <group>
      <Cylinder args={[4.7, 4.9, 0.12, 96]} material={M.rusted} castShadow={false} />
      {/* 标线、编号、锈迹都画在一张贴图里 */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.062} material={M.pad} receiveShadow>
        <circleGeometry args={[4.68, 96]} />
      </mesh>
    </group>
  );
}

/** 远景：一片干裂的地，外面围一圈画出来的残楼 */
function Wasteland() {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} material={M.ground} receiveShadow>
        <circleGeometry args={[86, 64]} />
      </mesh>
      <mesh position-y={17} material={M.ruins}>
        <cylinderGeometry args={[86, 86, 34, 64, 1, true]} />
      </mesh>
    </>
  );
}

function Controls() {
  const turn = useRig((s) => s.turn);
  // 仰角封顶在水平线，相机不会钻到地下
  return <OrbitControls target={[0, 2.2, -0.8]} autoRotate={turn} autoRotateSpeed={0.55} minDistance={4} maxDistance={34} maxPolarAngle={1.55} />;
}

/** 拆分程度朝目标匀速走；滑块直接改两者，按钮只改目标 */
function Conductor() {
  useFrame((_, dt) => {
    const { explode, target } = useRig.getState();
    if (explode === target) return;
    const step = dt / 2.2;
    useRig.setState({ explode: Math.abs(target - explode) <= step ? target : explode + Math.sign(target - explode) * step });
  });
  return null;
}

const ZENITH = new THREE.Color('#aab0b0'), HORIZON = new THREE.Color('#e6d6b4'), EARTH = new THREE.Color('#7a6a52');

/** 环境反射：一个沙尘天的穹顶。头顶灰白，地平线暖黄，脚下是地面返上来的土色 */
function DustSky() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const dome = new THREE.SphereGeometry(40, 32, 16);
    const p = dome.attributes.position, tint = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 40;
      (y > 0 ? c.lerpColors(HORIZON, ZENITH, y ** 0.6) : c.lerpColors(HORIZON, EARTH, Math.min(1, -y * 4))).toArray(tint, i * 3);
    }
    dome.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
    const pmrem = new THREE.PMREMGenerator(gl);
    const texture = pmrem.fromScene(new THREE.Scene().add(sky), 0.03).texture;
    const prev = scene.environment;
    scene.environment = texture;
    scene.environmentIntensity = 0.65; // 环境光压低，太阳照不到的一面才暗得下去
    return () => {
      scene.environment = prev;
      scene.environmentIntensity = 1;
      texture.dispose();
      pmrem.dispose();
      dome.dispose();
      sky.material.dispose();
    };
  }, [gl, scene]);
  return null;
}

createRoot(document.getElementById('stage')!, {
  camera: { position: [8.4, 5.6, 11.4], fov: 36 },
  onCreated: ({ raycaster }) => { raycaster.params.Line.threshold = 0.02; }, // 线默认 1 个单位内都算碰到，翅脉会抢走悬停
  onPointerMissed: () => useRig.setState({ pulled: {} }),
}).render(
  <>
    <color attach="background" args={[HAZE]} />
    <fog args={[HAZE, 24, 80]} />
    {/* 太阳压得低、从侧面来：影子拖得长，锈和接缝才显出来 */}
    <Studio ground={false} environment={false} size={16} sun={[-8, 6.5, 3]} intensity={1.1}>
      <DustSky />
      <Controls />
      <Conductor />
      <Dragonfly />
      <Deck />
      <Wasteland />
    </Studio>
  </>,
);

// ---------- 页面上的控制条：普通 DOM，读写同一个 store ----------
const $ = (id: string) => document.getElementById(id)!;
const slider = $('explode') as HTMLInputElement;
slider.addEventListener('input', () => {
  const v = Number(slider.value) / 100;
  useRig.setState({ explode: v, target: v });
});
$('toggle').addEventListener('click', () => useRig.setState((s) => ({ target: s.target > 0.5 ? 0 : 1, pulled: {} })));
$('flap').addEventListener('click', () => useRig.setState((s) => ({ flap: !s.flap })));
$('turn').addEventListener('click', () => useRig.setState((s) => ({ turn: !s.turn })));
const sync = (s: Rig) => {
  slider.value = String(Math.round(s.explode * 100));
  $('toggle').textContent = s.target > 0.5 ? '聚合' : '拆解';
  $('flap').setAttribute('aria-pressed', String(s.flap));
  $('turn').setAttribute('aria-pressed', String(s.turn));
  $('readout').textContent = `${PARTS.size} 个零件 · 分离 ${Math.round(s.explode * 100)}%`;
};
useRig.subscribe(sync);
sync(useRig.getState());
setTimeout(() => useRig.setState({ target: 0 }), 700); // 开场：从散件装起来
