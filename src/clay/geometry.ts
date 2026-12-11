// 黏土的形。三种做法：揉（团）、压（板）、搓（条），都是沿一根芯一圈圈铺出来的，再揉出起伏、按出指坑。
// 单位：1 ≈ 一个指节宽。起伏和指坑的大小跟着手走，不跟着东西的大小走：大东西上坑多，小东西上几乎没有。
import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { rng } from '../paper/print.ts';

export type Vec3 = [x: number, y: number, z: number];

const noise = new ImprovedNoise();
// 网格大约多密。只要比起伏的波长小几倍就够，更细的纹（指纹）交给材质
const STEP = 0.13;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 芯上的一圈：圆心、芯在这里的走向、截面的两个半径（都是 0 就是收口的那一点） */
interface Ring { at: THREE.Vector3; tangent: THREE.Vector3; a: number; b: number }

/** 把一圈圈连成面。corner 是截面有多方：2 是椭圆，越大越接近圆角矩形 */
function loft(rings: Ring[], corner: number, thin: number, seed: number, lumps: number): THREE.BufferGeometry {
  const widest = Math.max(...rings.map((r) => Math.max(r.a, r.b)));
  const sectors = clamp(Math.round((2 * Math.PI * widest) / STEP), 20, 128);
  const position: number[] = [], index: number[] = [], first: number[] = [], full: boolean[] = [];
  const normal = new THREE.Vector3(), side = new THREE.Vector3();
  rings.forEach(({ at, tangent, a, b }, i) => {
    // 截面的朝向沿着芯一路带过去，不让它拧
    if (i === 0) normal.set(Math.abs(tangent.y) < 0.9 ? 0 : 1, Math.abs(tangent.y) < 0.9 ? 1 : 0, 0);
    normal.addScaledVector(tangent, -normal.dot(tangent)).normalize();
    side.crossVectors(tangent, normal);
    first.push(position.length / 3);
    full.push(Math.max(a, b) > 1e-6);
    if (!full[i]) return void position.push(at.x, at.y, at.z);
    for (let j = 0; j < sectors; j++) {
      const angle = (j / sectors) * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle);
      const reach = (Math.abs(c / Math.max(a, 1e-4)) ** corner + Math.abs(s / Math.max(b, 1e-4)) ** corner) ** (-1 / corner);
      position.push(at.x + (normal.x * c + side.x * s) * reach, at.y + (normal.y * c + side.y * s) * reach, at.z + (normal.z * c + side.z * s) * reach);
    }
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    if (!full[i] && !full[i + 1]) continue;
    for (let j = 0; j < sectors; j++) {
      const k = (j + 1) % sectors;
      const a0 = first[i] + (full[i] ? j : 0), a1 = first[i] + (full[i] ? k : 0), b0 = first[i + 1] + (full[i + 1] ? j : 0), b1 = first[i + 1] + (full[i + 1] ? k : 0);
      if (full[i]) index.push(a0, a1, b0);
      if (full[i + 1]) index.push(a1, b1, b0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  knead(geometry, thin, seed, lumps);
  return geometry;
}

/** 揉：沿法线推出起伏，再按几个指坑。thin 是东西最薄处的一半，起伏不超过它的一成，小东西不会被揉走形 */
function knead(geometry: THREE.BufferGeometry, thin: number, seed: number, lumps: number): void {
  const random = rng(seed * 7919 + 13), p = geometry.attributes.position as THREE.BufferAttribute, n = geometry.attributes.normal as THREE.BufferAttribute;
  const ox = random() * 90, oy = random() * 90, oz = random() * 90;
  const height = Math.min(0.055, thin * 0.1) * lumps, depth = Math.min(0.07, thin * 0.14) * lumps;
  // 点数和面积成正比：大约每 8 个单位面积按一下
  const dents = thin < 0.2 ? [] : Array.from({ length: Math.min(8, Math.round(p.count / 250)) }, () => {
    const i = Math.floor(random() * p.count);
    return { x: p.getX(i), y: p.getY(i), z: p.getZ(i), r2: (0.3 + random() * 0.25) ** 2 };
  });
  const clay = new Float32Array(p.count * 3), sx = random() * 40, sy = random() * 40, sz = random() * 40;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let d = height * (noise.noise(x * 1.15 + ox, y * 1.15 + oy, z * 1.15 + oz) + 0.45 * noise.noise(x * 2.9 + oy, y * 2.9 + oz, z * 2.9 + ox));
    for (const dent of dents) {
      const w = 1 - ((x - dent.x) ** 2 + (y - dent.y) ** 2 + (z - dent.z) ** 2) / dent.r2;
      if (w > 0) d -= depth * w * w;
    }
    p.setXYZ(i, x + n.getX(i) * d, y + n.getY(i) * d, z + n.getZ(i) * d);
    // 材质照这个坐标贴指纹。每块错开一段，两块一样的东西上指纹也不重样
    clay.set([p.getX(i) + sx, p.getY(i) + sy, p.getZ(i) + sz], i * 3);
  }
  geometry.setAttribute('clay', new THREE.BufferAttribute(clay, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

const UP = new THREE.Vector3(0, 1, 0);
const level = (y: number, a: number, b: number): Ring => ({ at: new THREE.Vector3(0, y, 0), tangent: UP, a, b });

/** 揉出来的一团：球、蛋、扁豆。size 是三个方向的直径（一个数就是球），原点在正中 */
export function ballGeometry(size: number | Vec3, seed = 1, lumps = 1): THREE.BufferGeometry {
  const [x, y, z] = typeof size === 'number' ? [size, size, size] : size;
  const count = clamp(Math.round((Math.PI * (y + Math.max(x, z))) / 4 / STEP), 10, 48);
  const rings = Array.from({ length: count + 1 }, (_, i) => {
    const phi = (i / count) * Math.PI, r = i === 0 || i === count ? 0 : Math.sin(phi);
    return level((-Math.cos(phi) * y) / 2, (r * x) / 2, (r * z) / 2);
  });
  return loft(rings, 2, Math.min(x, y, z) / 2, seed, lumps);
}

/**
 * 压出来的一块板：面是平的，边是圆的。size 是宽、厚、深，原点在正中。
 * round：边倒多圆（默认厚度的一半，也就是整圈圆边）；corner：从上往下看有多方，2 是椭圆，默认 5（圆角矩形）
 */
export function slabGeometry(size: Vec3, seed = 1, lumps = 1, round?: number, corner = 5): THREE.BufferGeometry {
  const [w, h, d] = size, r = Math.min(round ?? h / 2, h / 2, w / 2, d / 2), a = w / 2 - r, b = d / 2 - r;
  const arc = [0, 1, 2, 3].map((k) => ((k / 3) * Math.PI) / 2), rings = [level(-h / 2, 0, 0)];
  for (const t of arc) rings.push(level(-h / 2 + r * (1 - Math.cos(t)), a + r * Math.sin(t), b + r * Math.sin(t)));
  for (const t of arc.reverse().slice(h - 2 * r < 1e-6 ? 1 : 0)) rings.push(level(h / 2 - r * (1 - Math.cos(t)), a + r * Math.sin(t), b + r * Math.sin(t)));
  // 顶面要有自己的点，起伏才推得出来（底面压在桌上，看不见，一把扇面带过）
  const across = Math.max(2, Math.round(Math.max(a, b) / 0.3));
  for (let k = across - 1; k > 0; k--) rings.push(level(h / 2, (a * k) / across, (b * k) / across));
  rings.push(level(h / 2, 0, 0));
  return loft(rings, corner, h / 2, seed, lumps);
}

/**
 * 搓出来的一条：path 从一头的尖到另一头的尖（两个点是直的，更多点就顺着弯），两头是圆的。
 * radius 给两个数就是一头粗一头细（胡萝卜、尾巴、角）
 */
export function rollGeometry(path: Vec3[], radius: number | [from: number, to: number], seed = 1, lumps = 1): THREE.BufferGeometry {
  const points = path.map((p) => new THREE.Vector3(...p));
  const curve = points.length === 2 ? new THREE.LineCurve3(points[0], points[1]) : new THREE.CatmullRomCurve3(points);
  const [r0, r1] = typeof radius === 'number' ? [radius, radius] : radius;
  const length = curve.getLength(), c0 = Math.min(r0, length / 2), c1 = Math.min(r1, length / 2), middle = length - c0 - c1;
  const stops = [0, ...[1, 2, 3].map((k) => c0 * (1 - Math.cos((k / 3) * (Math.PI / 2))))];
  const steps = Math.max(1, Math.round(middle / STEP));
  for (let k = 1; k <= steps; k++) stops.push(c0 + (middle * k) / steps);
  stops.push(...[2, 1].map((k) => length - c1 * (1 - Math.cos((k / 3) * (Math.PI / 2)))), length);
  const rings = stops.map((s, i): Ring => {
    const cap = s < c0 ? 1 - s / c0 : length - s < c1 ? 1 - (length - s) / c1 : 0;
    const r = i === 0 || i === stops.length - 1 ? 0 : (r0 + ((r1 - r0) * s) / length) * Math.sqrt(1 - cap * cap);
    return { at: curve.getPointAt(s / length), tangent: curve.getTangentAt(s / length), a: r, b: r };
  });
  return loft(rings, 2, (r0 + r1) / 2, seed, lumps);
}
