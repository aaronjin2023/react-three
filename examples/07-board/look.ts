// 任务沙盘的外观：贴图全部用画布现画（木纹、毛毡、木块顶上的纸签），材质和木块的几何全场共用。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { BLOCK, HEIGHT, PITCH, TRAY } from './layout.ts';
import { COLS, PRIORITIES, PROJECTS, ROWS, slotOf, wrapTitle } from './model.ts';
import type { Priority, Project } from './model.ts';

// ---------- 贴图：全部用画布现画 ----------
export const SANS = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif';
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type G = OffscreenCanvasRenderingContext2D;
export const hash = (text: string) => {
  let n = 7;
  for (const ch of text) n = (n * 31 + ch.codePointAt(0)!) % 2147483647;
  return n || 1;
};

function paint(w: number, h: number, draw: (g: G, w: number, h: number) => void, repeat?: [number, number]) {
  const canvas = new OffscreenCanvas(w, h); // 只是拿来画贴图，不上页面
  draw(canvas.getContext('2d')!, w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  return texture;
}

/** 一块木板：底色 + 顺着长边的木纹。纹路在横向上首尾相接，贴图平铺时看不出接缝 */
function wood(g: G, x: number, y: number, w: number, h: number, [r, gr, b]: number[], lines: number) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const k = 0.93 + rnd() * 0.14;
  g.fillStyle = `rgb(${r * k | 0},${gr * k | 0},${b * k | 0})`;
  g.fillRect(x, y, w, h);
  for (let i = 0; i < lines; i++) {
    const y0 = y + rnd() * h, amp = 1.5 + rnd() * 5, k1 = 1 + (rnd() * 2 | 0), k2 = 3 + (rnd() * 4 | 0), ph = rnd() * 6.28;
    g.strokeStyle = rnd() < 0.72 ? `rgba(70,42,18,${0.05 + rnd() * 0.1})` : `rgba(255,238,205,${0.05 + rnd() * 0.09})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    for (let px = 0; px <= w; px += 12) {
      const u = (px / w) * Math.PI * 2;
      g.lineTo(x + px, y0 + Math.sin(u * k1 + ph) * amp + Math.sin(u * k2 + ph * 2) * amp * 0.3);
    }
    g.stroke();
  }
  g.restore();
}

const T = {
  // 桌面：六条木板，每条在不同位置有一道对接缝
  table: paint(1024, 1024, (g, w, h) => {
    seed = 11;
    const n = 6, plank = h / n;
    for (let i = 0; i < n; i++) {
      wood(g, 0, i * plank, w, plank, [158, 116, 76], 30);
      g.fillStyle = 'rgba(46,26,10,0.5)';
      g.fillRect(0, i * plank, w, 2);
      g.fillRect(((i * 0.37 + 0.1) % 1) * w, i * plank, 2, plank);
    }
  }, [5, 3.25]),
  beech: paint(1024, 96, (g, w, h) => { seed = 23; wood(g, 0, 0, w, h, [214, 184, 140], 16); }),
  // 毛毡：细绒 + 缝线。画成灰的，颜色交给材质去乘
  felt: paint(Math.round(TRAY[0] * 110), Math.round(TRAY[1] * 110), (g, w, h) => {
    seed = 5;
    const px = w / TRAY[0];
    g.fillStyle = '#d2d2d2';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30000; i++) {
      const x = rnd() * w, y = rnd() * h, a = rnd() * 6.28, l = 2 + rnd() * 5;
      g.strokeStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.04 + rnd() * 0.1})` : `rgba(0,0,0,${0.04 + rnd() * 0.1})`;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    g.strokeStyle = 'rgba(255,255,255,0.62)';
    g.lineWidth = 2.5;
    g.lineCap = 'round';
    g.setLineDash([9, 8]);
    g.beginPath();
    g.roundRect(9, 9, w - 18, h - 18, 10);
    for (let i = 0; i < COLS * ROWS; i++) { // 每个格位一圈缝线
      const { col, row } = slotOf(i), bw = (BLOCK[0] + 0.1) * px, bd = (BLOCK[1] + 0.1) * px;
      g.roundRect(w / 2 + (col - (COLS - 1) / 2) * PITCH[0] * px - bw / 2, h / 2 + (row - (ROWS - 1) / 2) * PITCH[1] * px - bd / 2, bw, bd, 9);
    }
    g.stroke();
  }),
  mark: paint(256, 168, (g, w, h) => {
    g.strokeStyle = '#fff3d6';
    g.lineWidth = 7;
    g.beginPath();
    g.roundRect(7, 7, w - 14, h - 14, 15);
    g.stroke();
  }),
  blank: paint(512, 324, (g, w, h) => { seed = 41; wood(g, 0, 0, w, h, [228, 203, 164], 24); }),
};

/** 木块顶面：木头上贴一张纸签——标题、项目名、优先级的点；完成了盖一个章 */
export function labelTexture(title: string, project: Project, priority: Priority, done: boolean) {
  const { name, color } = PROJECTS.find((p) => p.id === project)!;
  return paint(512, 324, (g, w, h) => {
    seed = hash(title); // 每块木头纹路不一样，但同一个标题每次画出来一样
    wood(g, 0, 0, w, h, [228, 203, 164], 24);
    const m = 32, pw = w - m * 2, ph = h - m * 2;
    g.translate(m, m);
    g.shadowColor = 'rgba(70,45,20,0.4)';
    g.shadowBlur = 7;
    g.shadowOffsetY = 2;
    g.fillStyle = done ? '#ebe5d5' : '#f8f2e4';
    g.beginPath();
    g.roundRect(0, 0, pw, ph, 7);
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = color;
    g.beginPath();
    g.roundRect(0, 0, 15, ph, [7, 0, 0, 7]);
    g.fill();

    g.textBaseline = 'middle';
    g.font = `700 52px ${SANS}`;
    g.fillStyle = done ? 'rgba(42,38,34,0.5)' : '#2a2622';
    const lines = wrapTitle((t) => g.measureText(t).width, title, pw - 62);
    lines.forEach((line, i) => g.fillText(line, 38, (lines.length === 1 ? 92 : 60) + i * 64));

    g.font = `600 30px ${SANS}`;
    g.fillStyle = 'rgba(42,38,34,0.66)';
    g.fillText(name, 38, ph - 38);
    if (done) { // 做完了盖个章，顶掉优先级的点
      g.translate(pw - 92, ph - 50);
      g.rotate(-0.16);
      g.strokeStyle = g.fillStyle = 'rgba(176,52,38,0.86)';
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(-68, -34, 136, 68, 8);
      g.stroke();
      g.font = `900 40px ${SANS}`;
      g.textAlign = 'center';
      g.fillText('完成', 0, 3);
      return;
    }
    g.strokeStyle = g.fillStyle = priority === 3 ? '#b5432e' : 'rgba(42,38,34,0.72)';
    g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      g.beginPath();
      g.arc(pw - 86 + i * 30, ph - 38, 9, 0, Math.PI * 2);
      i < priority ? g.fill() : g.stroke();
    }
  });
}

// ---------- 材质和共用的几何 ----------
export const std = (options: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(options);
export const M = {
  table: std({ map: T.table, roughness: 0.74 }),
  edge: std({ color: '#8b6440', roughness: 0.8 }),
  floor: std({ color: '#cbbda4', roughness: 1 }),
  beech: std({ map: T.beech, roughness: 0.7 }),
  maple: std({ map: T.blank, roughness: 0.8 }),
  sign: std({ color: '#efe6d2', roughness: 0.85 }),
  felt: ['#7d7a70', '#62736a', '#66707c'].map((color) => std({ map: T.felt, color, roughness: 1 })),
  side: Object.fromEntries(PROJECTS.map((p) => [p.id, std({ color: p.color, roughness: 0.62, bumpMap: T.beech, bumpScale: 2 })])),
  mark: new THREE.MeshBasicMaterial({ map: T.mark, transparent: true, depthWrite: false }),
};
export const BLOCK_GEO = Object.fromEntries(PRIORITIES.map((p) => [p.id, new RoundedBoxGeometry(BLOCK[0], HEIGHT[p.id], BLOCK[1], 3, 0.05)]));
