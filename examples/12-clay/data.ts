// 花园里摆什么、摆在哪、什么颜色。全是数据：换一行就换一样东西。
// 单位：1 ≈ 一个指节宽；板的顶面是 y = 0。
import type { Vec3 } from 'qi3d/clay';

export const INK = '#2f2a2c', CREAM = '#f7efe1', BOARD = '#8cc152', LEAF = '#4f9a52', LEAF_LIGHT = '#74ba5c', BARK = '#8b5a3a', APPLE = '#dd3b30', SUN = '#f5c73c';
export const SNAIL = { body: '#f3c77c', shell: '#ea7440', swirl: '#b9472b', cheek: '#f29aa0' };

export const BOARD_SIZE: Vec3 = [16, 0.7, 11];

/** 蜗牛壳侧面的那一圈螺旋：贴着壳面从中心绕出来。side：壳的哪一面（1 朝 +z，-1 朝 -z） */
export function swirl(side: 1 | -1): Vec3[] {
  const points: Vec3[] = [];
  for (let a = 0.6; a <= Math.PI * 3.3; a += 0.45) {
    const r = 0.07 + (0.2 * a) / Math.PI;
    points.push([r * Math.cos(a), r * Math.sin(a) * side, side * (0.475 * Math.sqrt(1 - (r / 0.9) ** 2) + 0.02)]);
  }
  return points;
}

/** 蘑菇伞上的白点：方位角、仰角 */
export const DOTS: [around: number, up: number][] = [[0.4, 0.95], [1.5, 0.55], [2.5, 1.05], [3.6, 0.6], [4.6, 1.0], [5.6, 0.5]];

export const MUSHROOMS = [
  { at: [3.7, 0, -1.9] as Vec3, size: 1.3, color: '#e2483d', turn: 0.3, seed: 11 },
  { at: [5.3, 0, -0.5] as Vec3, size: 0.8, color: '#f08a3c', turn: 1.4, seed: 21 },
  { at: [2.4, 0, -3.3] as Vec3, size: 0.95, color: '#8f6ad3', turn: 2.2, seed: 31 },
];

export const FLOWERS = [
  { at: [1.9, 0, 3.5] as Vec3, color: '#f59fbd', height: 1.2, turn: -0.9, seed: 41 },
  { at: [3.6, 0, 2.5] as Vec3, color: '#7db6ee', height: 0.95, turn: -0.5, seed: 42 },
  { at: [-4.4, 0, 3.4] as Vec3, color: '#f4d24a', height: 1.1, turn: -1.3, seed: 43 },
  { at: [-6.3, 0, 0.8] as Vec3, color: '#f59fbd', height: 0.9, turn: -1.1, seed: 44 },
  { at: [6.1, 0, 3.1] as Vec3, color: '#f4d24a', height: 1.05, turn: -0.7, seed: 45 },
  { at: [0.4, 0, -4.1] as Vec3, color: '#7db6ee', height: 1.15, turn: -0.9, seed: 46 },
];

export const PEBBLES = [
  { at: [-2.7, 0, -4.1] as Vec3, size: [0.9, 0.5, 0.7] as Vec3, color: '#a9a6a0', turn: 0.4, seed: 51 },
  { at: [-1.8, 0, -4.5] as Vec3, size: [0.5, 0.32, 0.45] as Vec3, color: '#8e8b87', turn: 1.1, seed: 52 },
  { at: [6.5, 0, -3.2] as Vec3, size: [1.1, 0.6, 0.85] as Vec3, color: '#b6b2aa', turn: 2.0, seed: 53 },
  { at: [-6.8, 0, -3.3] as Vec3, size: [0.7, 0.42, 0.6] as Vec3, color: '#a9a6a0', turn: 0.9, seed: 54 },
  { at: [4.8, 0, 4.3] as Vec3, size: [0.6, 0.36, 0.5] as Vec3, color: '#8e8b87', turn: 2.7, seed: 55 },
  { at: [-0.6, 0, 4.4] as Vec3, size: [0.8, 0.4, 0.6] as Vec3, color: '#b6b2aa', turn: 1.7, seed: 56 },
];

export const GRASS: { at: Vec3; seed: number }[] = [
  [-3.1, 2.4], [-5.6, -1.6], [-2.2, -2.9], [0.9, 2.2], [2.9, 4.2], [4.7, 1.2], [6.6, 0.8], [1.3, -2.4], [5.9, -2.2], [-6.9, 3.6], [-0.9, 3.3], [3.1, -4.4], [-4.9, 4.4], [7.0, -4.3],
].map(([x, z], i) => ({ at: [x, 0, z], seed: 61 + i }));

/** 树冠是几团叶子攒出来的：位置、直径 */
export const CROWN: { at: Vec3; size: number }[] = [
  { at: [0, 3.2, 0], size: 2.4 }, { at: [-1.0, 2.75, 0.35], size: 1.7 }, { at: [1.0, 2.8, -0.2], size: 1.8 }, { at: [0.15, 2.65, 0.95], size: 1.6 }, { at: [-0.1, 4.05, -0.1], size: 1.5 },
];
export const APPLES: Vec3[] = [[0.8, 3.5, 0.95], [-0.95, 3.2, 1.0], [1.6, 2.75, 0.4], [-0.05, 2.45, 1.7], [0.25, 4.45, 0.55]];
