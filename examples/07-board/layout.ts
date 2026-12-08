// 任务沙盘的摆法：托盘和木块多大、每块木块落在哪、拖到某处会排在谁前面、机位退多远。只有尺寸和算术，不画东西。
import * as THREE from 'three';
import { COLS, ROWS, STATUSES, moveTask, shown, slotOf } from './model.ts';
import type { Priority, Project, Status, Task } from './model.ts';

export type Press = { id: string; x: number; y: number; planeY: number; dx: number; dz: number }; // 按住了还没拖开
export type Drag = { id: string; x: number; z: number; status: Status; before: string | null }; // 拖着

// ---------- 尺寸 ----------
export type Vec3 = [number, number, number];
export const BLOCK = [1.9, 1.2], PITCH = [2.12, 1.44]; // 木块占地，格距
export const HEIGHT: Record<Priority, number> = { 1: 0.34, 2: 0.52, 3: 0.74 }; // 优先级越高，木块越高
export const TRAY = [COLS * PITCH[0] + 0.46, ROWS * PITCH[1] + 0.46], WALL = [0.2, 0.3], TRAY_GAP = 0.8, TRAY_Z = 0.5;
export const zoneX = (zone: number) => (zone - 1) * (TRAY[0] + TRAY_GAP);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const slotXZ = (zone: number, index: number) => {
  const { col, row } = slotOf(index);
  return [zoneX(zone) + (col - (COLS - 1) / 2) * PITCH[0], TRAY_Z + (row - (ROWS - 1) / 2) * PITCH[1]];
};

/** 每块木块摆在哪。拖着的时候按"已经放下"来排，别的木块会先让出位置 */
export function layout(tasks: Task[], filter: Project | null, drag: Drag | null) {
  const order = drag ? moveTask(tasks, drag.id, drag.status, drag.before) : tasks;
  const placed: { task: Task; zone: number; x: number; y: number; z: number }[] = [];
  STATUSES.forEach((status, zone) => {
    const stacked: number[] = []; // 每个格位已经摞到多高
    order.filter((t) => t.status === status.id && shown(t, filter)).forEach((task, i) => {
      const [x, z] = slotXZ(zone, i), slot = i % (COLS * ROWS), y = stacked[slot] ?? 0;
      stacked[slot] = y + HEIGHT[task.priority];
      placed.push({ task, zone, x, y, z });
    });
  });
  return placed;
}

/** 木块拖到 (x, z) 时会落在哪个托盘、排在谁前面 */
export function dropAt(tasks: Task[], filter: Project | null, x: number, z: number, id: string) {
  let zone = 0;
  for (let i = 1; i < STATUSES.length; i++) if (Math.abs(x - zoneX(i)) < Math.abs(x - zoneX(zone))) zone = i;
  const status = STATUSES[zone].id;
  const peers = tasks.filter((t) => t.status === status && t.id !== id && shown(t, filter));
  const col = clamp(Math.round((x - zoneX(zone)) / PITCH[0] + (COLS - 1) / 2), 0, COLS - 1);
  const row = clamp(Math.round((z - TRAY_Z) / PITCH[1] + (ROWS - 1) / 2), 0, ROWS - 1);
  return { status, before: peers[row * COLS + col]?.id ?? null };
}

// ---------- 机位 ----------
export const FOV = 36, TARGET: Vec3 = [0, 0, -0.5];
const ELEVATION = 0.96;
/** 机位：从正前上方看，退到三个托盘和牌子都进画面为止；上面留给标题，下面留给控件 */
export function fitCamera(aspect: number) {
  const cam = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 500), p = new THREE.Vector3();
  const side = zoneX(2) + TRAY[0] / 2 + WALL[0] + 0.2, back = TRAY_Z - TRAY[1] / 2 - 1.5, front = TRAY_Z + TRAY[1] / 2 + 0.4;
  const corners: Vec3[] = [[side, 1, back], [-side, 1, back], [side, 0, front], [-side, 0, front]];
  for (let dist = 8; dist < 140; dist += 0.5) {
    cam.position.set(TARGET[0], TARGET[1] + dist * Math.sin(ELEVATION), TARGET[2] + dist * Math.cos(ELEVATION));
    cam.lookAt(...TARGET);
    cam.updateMatrixWorld();
    const fits = corners.every((c) => {
      p.set(...c).project(cam);
      return Math.abs(p.x) < 0.95 && p.y < 0.6 && p.y > -0.74;
    });
    if (fits) break;
  }
  return cam.position.toArray();
}
