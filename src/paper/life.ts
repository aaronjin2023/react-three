// 生气：往下飘的碎片（叶子、雪、花瓣、纸屑）、冒出来的烟、滑过纸面的云影。都是哑光的小纸片，小而慢，人不动它们也在动。
// 大小和快慢按主角的身高算，一套数字放到多大的世界里都合适。给定种子，每次都一样。
// 出处：papercraft 技能 v0.7.0 的 paper-life.js（作者 xikhar，MIT）里用到的三样，拆成了组件；别的（飞虫、鸟群、雾、小动物）没搬。
import * as THREE from 'three';
import { Fragment, h } from '../element.ts';
import { useEffect, useMemo, useRef } from '../hooks.ts';
import { useFrame, useThree } from '../three-hooks.ts';
import { createPortal } from '../reconciler.ts';
import { rng } from './print.ts';
import type { Outline, Pt } from './print.ts';

type Rnd = () => number;
type Range = [min: number, max: number];
type LifeBox = { w: number; d: number; h: number };
import { usePaper } from './stage.ts';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const pick = (r: Rnd, v: number | Range): number => (Array.isArray(v) ? lerp(v[0], v[1], r()) : v);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (v: number, c: number, w: number) => c + ((((v - c + w / 2) % w) + w) % w) - w / 2;
const unit = ([x, z]: readonly number[]): [number, number] => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
const ring = (n: number, r: (a: number) => number = () => 0.5, ky = 1): Outline => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r(a), Math.sin(a) * r(a) * ky] as Pt; });

/** 现成的几种剪法（大约一个单位宽，中心在原点）。cut 属性给名字，或者给自己的轮廓 [[x, y], …] */
export const cuts = {
  leaf: () => { const p = []; for (let i = 0; i <= 10; i++) { const t = i / 10; p.push([t - 0.5, 0.27 * Math.sin(Math.PI * t) ** 0.8]); } for (let i = 9; i >= 1; i--) { const t = i / 10; p.push([t - 0.5, -0.27 * Math.sin(Math.PI * t) ** 0.8]); } p.push([-0.5, -0.02], [-0.62, -0.03], [-0.62, 0.02]); return p; },
  petal: () => ring(16, (a) => 0.5 * (1 - 0.35 * Math.max(0, Math.cos(a)) ** 3), 0.62),
  flake: () => Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, r = i % 2 ? 0.2 : 0.5; return [Math.cos(a) * r, Math.sin(a) * r]; }),
  disc: () => ring(14),
  confetti: () => [[-0.4, -0.25], [0.4, -0.25], [0.4, 0.25], [-0.4, 0.25]],
};
const shapeOf = (cut: keyof typeof cuts | Outline) => new THREE.Shape((Array.isArray(cut) ? cut : cuts[cut]()).map(([x, y]) => new THREE.Vector2(x, y)));

const WIND: [number, number] = [0.94, 0.34], BOX = { w: 34, d: 30, h: 7.5 };
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

function paint(mesh: THREE.InstancedMesh, colors: string[], r: Rnd): void {
  for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, _c.set(colors[Math.floor(r() * colors.length) % colors.length]));
  mesh.instanceColor!.needsUpdate = true;
}

/**
 * 往下飘、落地停一会儿再消失的碎片：落叶、雪、花瓣、纸屑。
 *   <Fallers count={34} cut="leaf" colors={['#a3b182', '#d2a544']} size={[0.08, 0.15]} fall={[0.22, 0.5]} />
 * size / fall：大小、下落速度的范围（主角身高的倍数，每秒）。sway：左右飘多宽。tumble：翻得多快。land：落地后留几秒。
 * wind：风往哪吹 [x, z]；drift：被风带着走多快。box：它们活动的范围（主角身高的倍数），跟着镜头看的地方走。
 */
export function Fallers({ count = 40, colors = ['#efe6d2'], cut = 'leaf', size = [0.22, 0.33], fall = [0.7, 1.2], sway = 0.55, tumble = 1.5, land = 9, wind = WIND, drift = 0.9, box = BOX, seed = 1 }: {
  count?: number; colors?: string[]; cut?: keyof typeof cuts | Outline; size?: Range; fall?: Range; sway?: number; tumble?: number;
  /** 落地后留几秒 */
  land?: number;
  wind?: [x: number, z: number]; drift?: number; box?: LifeBox; seed?: number;
}) {
  const paper = usePaper(), H = paper.heroHeight, BW = box.w * H, BD = box.d * H, BH = box.h * H;
  const mesh = useRef<THREE.InstancedMesh>(null!);
  const outline = useMemo(() => shapeOf(cut), [cut]);
  // 每片九个数：x、离地多高、z、落速、飘的相位、大小、翻的角度、落地多久了（负数 = 还在空中）、翻的方向
  const sim = useMemo(() => ({ S: new Float32Array(count * 9), r: rng(seed * 7919 + 977) }), [count, seed]);
  const spawn = (i: number, top: boolean) => {
    const { S, r } = sim, o = i * 9, c = paper.target;
    S[o] = c.x + (r() - 0.5) * BW; S[o + 2] = c.z + (r() - 0.5) * BD; S[o + 1] = top ? BH * lerp(0.75, 1, r()) : BH * r();
    S[o + 3] = pick(r, fall) * H; S[o + 4] = r() * 6.28; S[o + 5] = pick(r, size) * H; S[o + 6] = r() * 6.28; S[o + 7] = -1; S[o + 8] = r();
  };

  useEffect(() => {
    paint(mesh.current, colors, sim.r);
    for (let i = 0; i < count; i++) { // 开场时已经有一些落在地上了
      spawn(i, false);
      if (sim.r() < 0.25) { sim.S[i * 9 + 1] = 0; sim.S[i * 9 + 7] = sim.r() * land; }
    }
  }, [sim, String(colors)]);

  useFrame((_, dt) => {
    const { S } = sim, c = paper.target, [wx, wz] = unit(wind), floor = 0.004 * H;
    for (let i = 0; i < count; i++) {
      const o = i * 9;
      if (S[o + 7] < 0) {
        S[o + 1] -= S[o + 3] * dt; S[o + 4] += dt * (1.1 + (i % 5) * 0.12); S[o + 6] += tumble * dt * (S[o + 8] < 0.5 ? 1 : -1);
        S[o] += wx * drift * H * dt; S[o + 2] += wz * drift * H * dt;
        if (S[o + 1] <= floor) { S[o + 1] = floor; S[o + 7] = 0; }
      } else if ((S[o + 7] += dt) >= land) spawn(i, true);
      S[o] = wrap(S[o], c.x, BW); S[o + 2] = wrap(S[o + 2], c.z, BD);
      const landed = S[o + 7] >= 0;
      _p.set(S[o] + (landed ? 0 : sway * H * Math.sin(S[o + 4])), S[o + 1], S[o + 2] + (landed ? 0 : sway * 0.6 * H * Math.cos(S[o + 4] * 0.7)));
      if (landed) { _e.set(-Math.PI / 2, 0, S[o + 6]); _s.setScalar(S[o + 5] * Math.max(0, 1 - S[o + 7] / land)); } // 平躺着，慢慢缩没
      else { _e.set(S[o + 6] * (0.6 + S[o + 8]), S[o + 6], S[o + 6] * 0.4); _s.setScalar(S[o + 5]); }
      mesh.current.setMatrixAt(i, _m.compose(_p, _q.setFromEuler(_e), _s));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return h('instancedMesh', { ref: mesh, args: [undefined, undefined, count], frustumCulled: false },
    h('shapeGeometry', { args: [outline] }),
    h('meshLambertMaterial', { side: THREE.DoubleSide }));
}

// 烟是一片圆纸，上面印一道螺旋的剪口
function spiral() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#cfc7b9'; g.lineWidth = 5.5; g.lineCap = 'round'; g.beginPath();
  for (let a = 0; a <= 9.5; a += 0.2) { const r = (0.07 + a * 0.062) / 0.9 * 64, x = 64 + (0.02 / 0.9) * 64 + Math.cos(a) * r, y = 64 - (0.05 / 0.9) * 64 + Math.sin(a) * r; if (a === 0) g.moveTo(x, y); else g.lineTo(x, y); }
  g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.offset.set(0.5, 0.5); // 轮廓的坐标是 -0.5..0.5，挪到 uv 上
  return t;
}
const DISC = shapeOf(ring(24)), _up = new THREE.Vector3(), _from = new THREE.Vector3(), _turn = new THREE.Quaternion(), _Z = new THREE.Vector3(0, 0, 1);

/**
 * 一股烟（烟囱、蒸汽、水壶）：把它放在冒烟的那个东西里面，烟就从那个位置冒出来。
 *   <Card …烟囱… /> <group position={[0, 2.1, 0]}><Puffs count={2} /></group>
 * 那个东西躺倒的时候不冒（折平的烟囱不冒烟）。count：同时有几团。life：一团活几秒。rise / drift：往上、顺风走多快。
 */
export function Puffs({ count = 3, life = 4.5, rise = 0.45, size = [0.2, 0.45], drift = 0.33, wobble = 0.075, spin = 0.5, colors = ['#f3e8d2', '#ece0c8'], wind = WIND, seed = 1 }: {
  count?: number; life?: number; rise?: number; size?: Range; drift?: number; wobble?: number; spin?: number; colors?: string[];
  wind?: [x: number, z: number]; seed?: number;
}) {
  const paper = usePaper(), H = paper.heroHeight;
  const scene = useThree((s) => s.scene);
  const anchor = useRef<THREE.Object3D>(null!), mesh = useRef<THREE.InstancedMesh>(null!);
  const map = useMemo(() => (typeof document === 'undefined' ? null : spiral()), []);
  const jitter = useMemo(() => { const r = rng(seed * 7919 + 1954); return Array.from({ length: count }, () => [r(), lerp(0.85, 1.15, r())]); }, [count, seed]);
  useEffect(() => () => map?.dispose(), [map]);
  useEffect(() => paint(mesh.current, colors, rng(seed)), [count, String(colors)]);

  useFrame((state) => {
    const a = anchor.current, m = mesh.current, t0 = state.clock.elapsedTime, [wx, wz] = unit(wind);
    a.updateWorldMatrix(true, false);
    m.visible = _up.set(0, 1, 0).transformDirection(a.matrixWorld).y >= 0.85;
    if (!m.visible) return;
    const from = a.getWorldPosition(_from);
    for (let k = 0; k < count; k++) {
      const [phase, big] = jitter[k], age = (t0 / life + phase + k / count) % 1, t = age * life;
      _p.set(from.x + wx * drift * H * t + Math.sin(t * 1.9 + k) * wobble * H, from.y + rise * H * t, from.z + wz * drift * H * t + Math.cos(t * 1.4 + k) * wobble * H);
      const s = lerp(size[0], size[1], age) * H * big * smooth(0, 0.12, age) * (1 - smooth(0.72, 1, age)); // 冒出来、长大、散掉
      _q.copy(state.camera.quaternion).multiply(_turn.setFromAxisAngle(_Z, spin * t + k * 2.1)); // 面朝镜头，在画面里慢慢转
      m.setMatrixAt(k, _m.compose(_p, _q, _s.setScalar(s)));
    }
    m.instanceMatrix.needsUpdate = true;
  });

  // 烟在世界里往上走，不能跟着冒烟的东西一起转：三维对象挂到场景根上，这里只留一个量位置用的空点
  return h(Fragment, null,
    h('group', { ref: anchor }),
    createPortal(h('instancedMesh', { ref: mesh, args: [undefined, undefined, count], frustumCulled: false },
      h('shapeGeometry', { args: [DISC] }),
      h('meshLambertMaterial', { side: THREE.DoubleSide, map })), scene));
}

// 一团边缘发虚的圆，当透明度贴图用（three 的 alphaMap 读绿色通道）
function blot(soft: number) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!, gr = g.createRadialGradient(64, 64, 0, 64, 64, 64), grey = (a: number) => `rgb(${[a, a, a].map((v) => Math.round(255 * v)).join(',')})`;
  gr.addColorStop(0, grey(1)); gr.addColorStop(soft, grey(0.55)); gr.addColorStop(1, grey(0));
  g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/**
 * 云影：几团又大又虚的影子慢慢滑过纸面（有云的晴天）。
 * size：多大（主角身高的倍数）。alpha：多深。speed：顺风滑多快。
 */
export function CloudShadows({ count = 4, size = [13, 22], alpha = 0.15, speed = 0.57, color = '#0b0a1c', wind = WIND, box = BOX, seed = 1 }: {
  count?: number; size?: Range; alpha?: number; speed?: number; color?: THREE.ColorRepresentation; wind?: [x: number, z: number]; box?: LifeBox; seed?: number;
}) {
  const paper = usePaper(), H = paper.heroHeight, BW = box.w * H * 1.5, BD = box.d * H * 1.5;
  const group = useRef<THREE.Group>(null!);
  const alphaMap = useMemo(() => (typeof document === 'undefined' ? null : blot(0.62)), []);
  useEffect(() => () => alphaMap?.dispose(), [alphaMap]);

  useEffect(() => {
    const r = rng(seed * 7919 + 2931), c = paper.target;
    for (const m of group.current.children) {
      const s = pick(r, size) * H;
      m.position.set(c.x + (r() - 0.5) * BW, 0.04 * H, c.z + (r() - 0.5) * BD);
      m.scale.set(s, s * lerp(0.55, 0.8, r()), 1);
      m.rotation.z = r() * 3;
    }
  }, [count, seed]);

  useFrame((_, dt) => {
    const c = paper.target, [wx, wz] = unit(wind);
    for (const m of group.current.children) {
      m.position.x = wrap(m.position.x + wx * speed * H * dt, c.x, BW);
      m.position.z = wrap(m.position.z + wz * speed * H * dt, c.z, BD);
    }
  });

  return h('group', { ref: group }, Array.from({ length: count }, (_, i) =>
    h('mesh', { key: i, 'rotation-x': -Math.PI / 2, renderOrder: -1 },
      h('planeGeometry', { args: [1, 1] }),
      h('meshBasicMaterial', { color, alphaMap, transparent: true, opacity: alpha, depthWrite: false }))));
}
