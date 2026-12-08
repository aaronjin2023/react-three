// 镇子里有什么。全是数据：换一份，就是另一个镇子。
import type { CarProps, Place } from './parts.tsx';

type Vec3 = [number, number, number];

export const HOUSES: Place[] = [
  { id: 'bakery', name: '面包房', note: '清晨五点开炉', at: [-1.9, 1.1], turn: 0.5, size: [1.3, 0.9, 1.1], wall: '#f1c27d', roof: '#b5482f' },
  { id: 'post', name: '邮局', note: '信走得慢，但都会到', at: [1.6, 1.5], turn: -0.4, size: [1.5, 1.1, 1.0], wall: '#e8e2d2', roof: '#2f5bea' },
  { id: 'clinic', name: '诊所', note: '周三休息', at: [1.9, -1.2], turn: -2.2, size: [1.2, 1.3, 1.1], wall: '#f4f1ea', roof: '#3a8f7b' },
  { id: 'school', name: '小学', note: '一共二十三个学生', at: [-1.5, -1.6], turn: 2.5, size: [1.9, 0.9, 1.0], wall: '#f0d9a8', roof: '#8a4b2d' },
  { id: 'tea', name: '茶馆', note: '下雨天人最多', at: [0.1, 0.1], turn: 0, size: [1.0, 1.5, 1.0], wall: '#d9c7b0', roof: '#5b4a8a' },
];

/** 环路：内外半径。小车在路中间跑 */
export const ROAD = { inner: 3.25, outer: 3.95 };
export const CARS: CarProps[] = [
  { radius: 3.6, speed: 0.5, color: '#e5482d' },
  { radius: 3.6, speed: 0.38, color: '#2f5bea', phase: 2.4 },
];
export const WINDMILL = { at: [5.6, 0, -2.4] satisfies Vec3, turn: -0.7 };
/** 树林：从 near 到 far 这一圈里种 count 棵，风车周围留一块空地 */
export const FOREST = { count: 150, near: 5.2, far: 13.2, seed: 7, clearings: [{ x: WINDMILL.at[0], z: WINDMILL.at[2], radius: 1.6 }] };
export const CLOUDS: { position: Vec3; scale?: number }[] = [
  { position: [-4, 5.2, -3], scale: 1.3 },
  { position: [3.5, 6, 1] },
  { position: [0, 5.6, -7], scale: 1.6 },
];
