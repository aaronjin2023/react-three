// 机械蜻蜓的外观：贴图全部现画，不带图片文件；材质全场共用这几份。
// 废土：掉漆生锈的钢板、蒙尘的玻璃、干裂的地。没有会发光的零件，也没有后期。
import * as THREE from 'three';

type G = OffscreenCanvasRenderingContext2D;

export const HAZE = '#b3a58c'; // 沙尘天：天、雾、地平线都是这一个颜色

// ---------- 贴图：全部现画，不带图片文件 ----------
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // 固定种子：每次打开长得一样
const gray = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
function paint(size: number | [number, number], draw: (g: G, w: number, h: number) => void, { repeat, color = false }: { repeat?: [number, number]; color?: boolean } = {}) {
  const [w, h] = Array.isArray(size) ? size : [size, size];
  const c = new OffscreenCanvas(w, h); // 只是拿来画贴图，不上页面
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
export const M = {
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
