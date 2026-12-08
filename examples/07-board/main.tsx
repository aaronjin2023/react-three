// 任务沙盘：桌上三个木托盘（待办 / 进行中 / 完成），一个任务一块木块。
// 木块摆在哪完全由 store 里的 tasks 数组决定——拖到别的托盘，就是改它的 status 和它在数组里的位置。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRoot, createStore, extend, memo, useEffect, useMemo, useState, useThree } from 'qi3d';
import { Box, Cylinder, Label, Motion, OrbitControls, Studio, useCursor } from 'qi3d/kit';
import { COLS, PRIORITIES, PROJECTS, ROWS, SAMPLE, STATUSES, TASK_MAX, cleanTitle, moveTask, sanitize, slotOf, wrapTitle } from './model.ts';
import type { Priority, Project, Status, Task } from './model.ts';

extend({ RoundedBoxGeometry }); // 之后就能写 <roundedBoxGeometry>

// ---------- 数据：存在浏览器本地 ----------
const KEY = 'qi3d-board-v1';
function load() {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? SAMPLE;
  } catch {
    return SAMPLE; // 存的东西坏了，或者浏览器不给读
  }
}
const shown = (task: Task, filter: Project | null) => !filter || task.project === filter;

type Press = { id: string; x: number; y: number; planeY: number; dx: number; dz: number };
type Drag = { id: string; x: number; z: number; status: Status; before: string | null };
type Board = {
  tasks: Task[];
  filter: Project | null; // 只看某个项目；null 是全部
  selected: string | null;
  press: Press | null; // 按住了还没拖开
  drag: Drag | null; // 拖着
  add(rawTitle: string, project: string): boolean;
  patch(id: string, changes: Partial<Record<keyof Task, unknown>>): void; // 改的值没验过，交给 sanitize 把关
  move(id: string, status: Status, before?: string | null): void;
  remove(id: string): void;
  select(id: string | null): void;
};

const useBoard = createStore<Board>((set, get) => ({
  tasks: load(),
  filter: null,
  selected: null,
  press: null,
  drag: null,
  add(rawTitle, project) {
    const title = cleanTitle(rawTitle), { tasks, filter } = get();
    const known = PROJECTS.find((p) => p.id === project)?.id;
    if (!title || tasks.length >= TASK_MAX || !known) return false;
    const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    // 正筛着别的项目的话放开筛选，不然新木块加了却看不见
    set({ tasks: [...tasks, { id, title, project: known, status: 'todo', priority: 2 }], selected: id, filter: filter === known ? filter : null });
    return true;
  },
  patch(id, changes) {
    const tasks = get().tasks.map((t) => (t.id === id ? { ...t, ...changes } : t));
    const clean = sanitize(tasks);
    if (clean?.length === tasks.length) set({ tasks: clean }); // 改坏了（空标题之类）就不收
  },
  move: (id, status, before) => set({ tasks: moveTask(get().tasks, id, status, before) }),
  remove: (id) => set({ tasks: get().tasks.filter((t) => t.id !== id), selected: null }),
  select(id) {
    const { tasks, filter } = get(), task = tasks.find((t) => t.id === id);
    set({ selected: task ? id : null, filter: task && !shown(task, filter) ? null : filter });
  },
}));
const { add, patch, move, remove, select } = useBoard.getState();

// ---------- 尺寸 ----------
type Vec3 = [number, number, number];
const BLOCK = [1.9, 1.2], PITCH = [2.12, 1.44]; // 木块占地，格距
const HEIGHT: Record<Priority, number> = { 1: 0.34, 2: 0.52, 3: 0.74 }; // 优先级越高，木块越高
const TRAY = [COLS * PITCH[0] + 0.46, ROWS * PITCH[1] + 0.46], WALL = [0.2, 0.3], TRAY_GAP = 0.8, TRAY_Z = 0.5;
const zoneX = (zone: number) => (zone - 1) * (TRAY[0] + TRAY_GAP);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slotXZ = (zone: number, index: number) => {
  const { col, row } = slotOf(index);
  return [zoneX(zone) + (col - (COLS - 1) / 2) * PITCH[0], TRAY_Z + (row - (ROWS - 1) / 2) * PITCH[1]];
};

/** 每块木块摆在哪。拖着的时候按"已经放下"来排，别的木块会先让出位置 */
function layout(tasks: Task[], filter: Project | null, drag: Drag | null) {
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
function dropAt(x: number, z: number, id: string) {
  const { tasks, filter } = useBoard.getState();
  let zone = 0;
  for (let i = 1; i < STATUSES.length; i++) if (Math.abs(x - zoneX(i)) < Math.abs(x - zoneX(zone))) zone = i;
  const status = STATUSES[zone].id;
  const peers = tasks.filter((t) => t.status === status && t.id !== id && shown(t, filter));
  const col = clamp(Math.round((x - zoneX(zone)) / PITCH[0] + (COLS - 1) / 2), 0, COLS - 1);
  const row = clamp(Math.round((z - TRAY_Z) / PITCH[1] + (ROWS - 1) / 2), 0, ROWS - 1);
  return { status, before: peers[row * COLS + col]?.id ?? null };
}

// ---------- 贴图：全部用画布现画 ----------
const SANS = '"PingFang SC", "Hiragino Sans GB", "Noto Sans SC", system-ui, sans-serif';
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
type G = CanvasRenderingContext2D;
const hash = (text: string) => {
  let n = 7;
  for (const ch of text) n = (n * 31 + ch.codePointAt(0)!) % 2147483647;
  return n || 1;
};

function paint(w: number, h: number, draw: (g: G, w: number, h: number) => void, repeat?: [number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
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
function labelTexture(title: string, project: Project, priority: Priority, done: boolean) {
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
const std = (options: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(options);
const M = {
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
const BLOCK_GEO = Object.fromEntries(PRIORITIES.map((p) => [p.id, new RoundedBoxGeometry(BLOCK[0], HEIGHT[p.id], BLOCK[1], 3, 0.05)]));

// ---------- 场景 ----------
type BlockProps = { id: string; title: string; project: Project; priority: Priority; done: boolean; x: number; y: number; z: number; mode: 'held' | 'picked' | 'rest' };

const Block = memo(function Block({ id, title, project, priority, done, x, y, z, mode }: BlockProps) {
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && mode !== 'held', 'grab');
  const mats = useMemo(() => {
    const side = M.side[project];
    return [side, side, std({ map: labelTexture(title, project, priority, done), roughness: 0.8 }), M.maple, side, side];
  }, [title, project, priority, done]);
  useEffect(() => () => {
    mats[2].map?.dispose();
    mats[2].dispose();
  }, [mats]);

  const lift = mode === 'held' ? 0.9 : mode === 'picked' ? 0.3 : hovered ? 0.06 : 0;
  const yaw = mode === 'held' ? 0 : ((hash(id) % 100) / 100 - 0.5) * 0.08; // 手摆的，不会那么正
  return (
    <Motion position={[x, y + lift, z]} rotation={[0, yaw, 0]} stiffness={mode === 'held' ? 30 : 11} initial={{ position: [x, y + 2.2, z] }}>
      <mesh
        position-y={HEIGHT[priority] / 2}
        castShadow
        receiveShadow
        material={mats}
        onPointerDown={(e) => {
          const native = e.nativeEvent as PointerEvent | null; // 这里只会是 pointerdown
          if (native?.button) return; // 只认主键
          e.stopPropagation();
          const { clientX = 0, clientY = 0 } = native ?? {};
          // 记下抓在木块的哪个位置，拖的时候木块不会跳到指针正中
          useBoard.setState({ press: { id, x: clientX, y: clientY, planeY: e.point.y, dx: x - e.point.x, dz: z - e.point.z } });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <primitive key={priority} object={BLOCK_GEO[priority]} attach="geometry" />
      </mesh>
    </Motion>
  );
});

function Tray({ zone }: { zone: number }) {
  const [w, d] = TRAY, [t, h] = WALL;
  const wall = (key: string, position: Vec3, size: Vec3) => (
    <mesh key={key} position={position} castShadow receiveShadow material={M.beech}>
      <roundedBoxGeometry args={[...size, 3, 0.05]} />
    </mesh>
  );
  return (
    <group position={[zoneX(zone), 0, TRAY_Z]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.02} receiveShadow material={M.felt[zone]}>
        <planeGeometry args={[w, d]} />
      </mesh>
      {wall('l', [-(w + t) / 2, h / 2, 0], [t, h, d + t * 2])}
      {wall('r', [(w + t) / 2, h / 2, 0], [t, h, d + t * 2])}
      {wall('b', [0, h / 2, -(d + t) / 2], [w, h, t])}
      {wall('f', [0, h / 2, (d + t) / 2], [w, h, t])}
    </group>
  );
}

/** 托盘后面立的小牌子：名字和这一盘里有几块 */
function Sign({ zone, text }: { zone: number; text: string }) {
  return (
    <group position={[zoneX(zone), 0, TRAY_Z - TRAY[1] / 2 - WALL[0] - 0.66]}>
      <mesh position-y={0.08} castShadow receiveShadow material={M.beech}>
        <roundedBoxGeometry args={[1.5, 0.16, 0.56, 3, 0.04]} />
      </mesh>
      <group position-y={0.14} rotation-x={-0.36}>
        <mesh position-y={0.44} castShadow receiveShadow material={M.sign}>
          <roundedBoxGeometry args={[2.7, 0.88, 0.1, 3, 0.04]} />
        </mesh>
        <Label billboard={false} text={text} size={0.5} color="#2e241b" font={`800 96px ${SANS}`} position={[0, 0.44, 0.056]} />
      </group>
    </group>
  );
}

function SlotMark({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <mesh position={[x, y + 0.035, z]} rotation-x={-Math.PI / 2} material={M.mark}>
      <planeGeometry args={[BLOCK[0] + 0.24, BLOCK[1] + 0.24]} />
    </mesh>
  );
}

function Board() {
  const tasks = useBoard((s) => s.tasks), filter = useBoard((s) => s.filter);
  const selected = useBoard((s) => s.selected), drag = useBoard((s) => s.drag);
  const placed = layout(tasks, filter, drag);
  const mark = placed.find((p) => p.task.id === (drag ? drag.id : selected));
  return (
    <>
      {STATUSES.map((status, zone) => (
        <group key={status.id}>
          <Tray zone={zone} />
          <Sign zone={zone} text={`${status.name} · ${placed.filter((p) => p.zone === zone).length}`} />
        </group>
      ))}
      {placed.map(({ task, x, y, z }) => {
        const held = drag?.id === task.id;
        return (
          <Block
            key={task.id} id={task.id} title={task.title} project={task.project} priority={task.priority} done={task.status === 'done'}
            x={held ? drag.x : x} y={held ? 0 : y} z={held ? drag.z : z}
            mode={held ? 'held' : task.id === selected ? 'picked' : 'rest'}
          />
        );
      })}
      {mark && <SlotMark x={mark.x} y={mark.y} z={mark.z} />}
    </>
  );
}

/**
 * 拖动。按下由木块自己的 onPointerDown 记到 store 里；之后的移动和松手挂在 window 上、自己拿射线去打一个水平面——
 * 不走场景的悬停事件，是因为指针一快就会滑出木块，而且别的木块会把移动事件挡掉。
 */
function Dragging() {
  const { camera, canvas } = useThree();
  const press = useBoard((s) => s.press);
  useCursor(useBoard((s) => !!s.drag), 'grabbing');
  useEffect(() => {
    if (!press || !canvas) return;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), at = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -press.planeY);
    const onMove = (e: PointerEvent) => {
      if (!useBoard.getState().drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return; // 手抖不算拖
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, at)) return;
      const x = clamp(at.x + press.dx, zoneX(0) - TRAY[0], zoneX(2) + TRAY[0]);
      const z = clamp(at.z + press.dz, TRAY_Z - TRAY[1], TRAY_Z + TRAY[1]);
      useBoard.setState({ drag: { id: press.id, x, z, ...dropAt(x, z, press.id) } });
    };
    const onUp = () => {
      const { drag, tasks, selected } = useBoard.getState();
      if (drag) useBoard.setState({ tasks: moveTask(tasks, drag.id, drag.status, drag.before), press: null, drag: null });
      else useBoard.setState({ selected: selected === press.id ? null : press.id, press: null }); // 没拖开：算点了一下
    };
    const onCancel = () => useBoard.setState({ press: null, drag: null });
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };
  }, [press, camera, canvas]);
  return null;
}

function Desk() {
  return (
    <>
      <mesh position-y={-0.35} receiveShadow material={[M.edge, M.edge, M.table, M.edge, M.edge, M.edge]}>
        <roundedBoxGeometry args={[40, 0.7, 26, 3, 0.1]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-9} material={M.floor}>
        <circleGeometry args={[90, 48]} />
      </mesh>
    </>
  );
}

// 桌上的小东西：盖"完成"的印章和印泥，两块还没写字的木块。摆在牌子之间的空当里
function Props() {
  const gap = (TRAY[0] + TRAY_GAP) / 2, z = TRAY_Z - TRAY[1] / 2 - WALL[0] - 0.8;
  return (
    <>
      <group position={[gap - 0.45, 0, z]} rotation-y={-0.16}>
        <Box args={[1.3, 0.16, 0.92]} position={[0, 0.08, 0]} color="#3a3531" roughness={0.5} metalness={0.4} />
        <Box args={[1.14, 0.05, 0.76]} position={[0, 0.165, 0]} color="#8a2e24" roughness={0.95} />
        <group position={[1.08, 0, 0.12]}>
          <Cylinder args={[0.3, 0.33, 0.26, 24]} position={[0, 0.13, 0]} material={M.beech} />
          <Cylinder args={[0.13, 0.2, 0.5, 20]} position={[0, 0.5, 0]} material={M.beech} />
          <Cylinder args={[0.2, 0.15, 0.16, 20]} position={[0, 0.82, 0]} color="#8a2e24" roughness={0.6} />
        </group>
      </group>
      {[[0, 0, 0.1], [0.1, HEIGHT[2], -0.14]].map(([x, y, yaw], i) => (
        <mesh key={i} position={[-gap + x, y + HEIGHT[2] / 2, z - 0.1]} rotation-y={yaw} castShadow receiveShadow material={M.maple}>
          <primitive object={BLOCK_GEO[2]} attach="geometry" />
        </mesh>
      ))}
    </>
  );
}

const FOV = 36, TARGET: Vec3 = [0, 0, -0.5], ELEVATION = 0.96;
/** 机位：从正前上方看，退到三个托盘和牌子都进画面为止；上面留给标题，下面留给控件 */
function fitCamera(aspect: number) {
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

function App() {
  const busy = useBoard((s) => !!s.press);
  return (
    <Studio background="#dccfb9" ground={false} fog={[40, 110]} size={26} sun={[-5, 13, 6]} intensity={1.05}>
      <OrbitControls
        enabled={!busy} target={TARGET} minDistance={5} maxDistance={70}
        minPolarAngle={0.08} maxPolarAngle={1.3} minAzimuthAngle={-1} maxAzimuthAngle={1}
      />
      <Dragging />
      <Desk />
      <Props />
      <Board />
    </Studio>
  );
}

createRoot(document.getElementById('stage')!, {
  camera: { position: fitCamera(window.innerWidth / window.innerHeight), fov: FOV },
  onPointerMissed: () => select(null),
}).render(<App />);

// ---------- 页面上的控件：普通 DOM，读写同一个 store ----------
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const dot = (color: string) => {
  const d = el('i', { className: 'dot' });
  d.style.background = color;
  return d;
};
const pressed = (button: Element, on: boolean) => button.setAttribute('aria-pressed', String(on));
const current = () => {
  const { tasks, selected } = useBoard.getState();
  return tasks.find((t) => t.id === selected);
};

const notice = $('notice');
let noticeTimer = 0;
function say(text: string, stay = false) {
  clearTimeout(noticeTimer);
  notice.textContent = text;
  if (text && !stay) noticeTimer = setTimeout(() => { notice.textContent = ''; }, 6000);
}

// 存：任务一变就写回本地。shortcut: 两个标签页同时开会互相覆盖，接真数据源时换掉这一段
let saved = useBoard.getState().tasks, saveFailed = false;
useBoard.subscribe((s) => {
  if (s.tasks === saved) return;
  saved = s.tasks;
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
    if (saveFailed) say('');
    saveFailed = false;
  } catch {
    saveFailed = true;
    say('没存上：浏览器不让写本地存储，刷新后这次的改动会丢', true);
  }
});

/** 删东西要点两下：第一下只换成确认字样，三秒不点就算了 */
function twice(button: HTMLElement, action: () => void) {
  const label = button.textContent;
  let timer = 0;
  const disarm = () => {
    clearTimeout(timer);
    timer = 0;
    button.textContent = label;
  };
  button.addEventListener('click', () => {
    if (timer) {
      disarm();
      action();
    } else {
      button.textContent = `确认${label}？`;
      timer = setTimeout(disarm, 3000);
    }
  });
  button.addEventListener('blur', disarm);
}

// 新建
const newTitle = $<HTMLInputElement>('new-title'), newProject = $<HTMLSelectElement>('new-project'), editProject = $<HTMLSelectElement>('edit-project');
for (const p of PROJECTS) {
  newProject.append(el('option', { value: p.id, textContent: p.name }));
  editProject.append(el('option', { value: p.id, textContent: p.name }));
}
$('new').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!cleanTitle(newTitle.value)) newTitle.focus();
  else if (add(newTitle.value, newProject.value)) newTitle.value = '';
  else say(`最多放 ${TASK_MAX} 个任务，先清掉几个再加`);
});

// 按项目筛选（顺带当图例）
const FILTERS: { id: Project | null; name: string; color?: string }[] = [{ id: null, name: '全部' }, ...PROJECTS];
const chips = FILTERS.map((p) => {
  const b = el('button', { type: 'button' }, ...(p.color ? [dot(p.color)] : []), p.name);
  b.addEventListener('click', () => {
    useBoard.setState({ filter: p.id });
    if (p.id) newProject.value = p.id;
  });
  $('filters').append(b);
  return (s: Board) => pressed(b, s.filter === p.id);
});

// 选中的任务：改标题、项目、优先级、放在哪、删除
const editor = $('editor'), editTitle = $<HTMLInputElement>('edit-title');
editTitle.addEventListener('input', () => {
  const task = current();
  if (task && cleanTitle(editTitle.value)) patch(task.id, { title: editTitle.value }); // 删空了先不收，等失去焦点时写回原标题
});
editTitle.addEventListener('blur', () => { editTitle.value = current()?.title ?? ''; });
editProject.addEventListener('change', () => {
  const task = current();
  if (task) patch(task.id, { project: editProject.value });
});
/** 一排只能按下一个的按钮；返回的函数按当前任务刷新哪个是按下的 */
function segment<K extends 'priority' | 'status'>(field: K, options: { id: Task[K]; name: string }[], pick: (task: Task, value: Task[K]) => void) {
  return options.map((o) => {
    const b = el('button', { type: 'button', textContent: o.name });
    b.addEventListener('click', () => {
      const task = current();
      if (task && task[field] !== o.id) pick(task, o.id);
    });
    $(`edit-${field}`).append(b);
    return (task: Task) => pressed(b, task[field] === o.id);
  });
}
const segments = [
  ...segment('priority', PRIORITIES, (task, v) => patch(task.id, { priority: v })),
  ...segment('status', STATUSES, (task, v) => move(task.id, v)),
];
twice($('remove'), () => {
  const task = current();
  if (task) remove(task.id);
});
$('close').addEventListener('click', () => select(null));
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') useBoard.setState({ press: null, drag: null, selected: null }); // 拖到一半按 Esc：放回原处
});

// 清单：不用鼠标也能选中任务
const drawer = $('list'), groups = $('groups'), toggle = $('toggle-list');
toggle.addEventListener('click', () => {
  drawer.hidden = !drawer.hidden;
  pressed(toggle, !drawer.hidden);
  if (!drawer.hidden) drawList(useBoard.getState());
});
groups.addEventListener('click', (e) => {
  const id = (e.target as Element).closest('button')?.dataset.id;
  if (id) select(id);
});
twice($('reset'), () => useBoard.setState({ tasks: SAMPLE, selected: null, filter: null }));
function drawList(s: Board) {
  groups.replaceChildren(...STATUSES.map((status) => {
    const items = s.tasks.filter((t) => t.status === status.id);
    return el('section', {},
      el('h2', { textContent: `${status.name} ${items.length}` }),
      el('ul', {}, ...items.map((t) => {
        const b = el('button', { type: 'button' }, dot(PROJECTS.find((p) => p.id === t.project)!.color), t.title);
        b.dataset.id = t.id;
        pressed(b, t.id === s.selected);
        return el('li', {}, b);
      })));
  }));
}

let last: Partial<Board> = {};
function sync(s: Board) {
  if (s.tasks === last.tasks && s.selected === last.selected && s.filter === last.filter) return; // 拖动时每一下都会进来
  const task = s.tasks.find((t) => t.id === s.selected);
  editor.hidden = !task;
  if (task) {
    if (s.selected !== last.selected || document.activeElement !== editTitle) editTitle.value = task.title;
    editProject.value = task.project;
    for (const update of segments) update(task);
  }
  for (const update of chips) update(s);
  if (!drawer.hidden && s.tasks !== last.tasks) drawList(s);
  for (const b of groups.querySelectorAll('button')) pressed(b, b.dataset.id === s.selected);
  $('stats').textContent = `${s.tasks.length} 项 · 完成 ${s.tasks.filter((t) => t.status === 'done').length}`;
  last = s;
}
useBoard.subscribe(sync);
sync(useBoard.getState());
