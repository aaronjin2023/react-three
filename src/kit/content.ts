// 文字标签、网页浮层、大批量实例。
import * as THREE from 'three';
import { h } from '../element.ts';
import type { NodeProps } from '../elements.ts';
import { useEffect, useMemo, useRef } from '../hooks.ts';
import { useFrame, useThree } from '../three-hooks.ts';
import { createRoot as createPage } from '../dom/root.ts';
import type { Root as PageRoot } from '../dom/root.ts';
import type { QiElement, QiNode } from '../types.ts';

type Vec3 = [number, number, number];
type GroupProps = NodeProps<typeof THREE.Group>;

export type LabelProps = Omit<NodeProps<typeof THREE.Sprite>, 'args'> & {
  text: string | number;
  /** 世界单位的字高 */
  size?: number;
  color?: string; background?: string; font?: string; padding?: number; radius?: number;
  /** 默认 true：永远面向相机 */
  billboard?: boolean;
};

/**
 * 场景里的文字（画在 canvas 贴图上，不需要字体文件）。size 是世界单位的字高。
 * 默认永远面向相机；billboard={false} 变成一块可以摆朝向的平面。
 */
export function Label({
  text, size = 0.3, color = '#ffffff', background, font = '600 64px system-ui, sans-serif',
  padding = 20, radius = 16, billboard = true, ...props
}: LabelProps): QiElement | null {
  const made = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    ctx.font = font;
    const m = ctx.measureText(String(text));
    const textH = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 64;
    canvas.width = Math.ceil(m.width + padding * 2);
    canvas.height = Math.ceil(textH + padding * 2);
    ctx.font = font; // 改尺寸会重置上下文
    if (background) {
      ctx.fillStyle = background;
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, canvas.height, radius);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(text), padding, padding + m.actualBoundingBoxAscent);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { texture, aspect: canvas.width / canvas.height };
  }, [text, color, background, font, padding, radius]);

  useEffect(() => () => made?.texture.dispose(), [made]);
  if (!made) return null;

  const scale = [made.aspect * size, size, 1];
  return billboard
    ? h('sprite', { scale, ...props }, h('spriteMaterial', { map: made.texture, transparent: true, depthWrite: false }))
    : h('mesh', { scale, ...props },
      h('planeGeometry'),
      h('meshBasicMaterial', { map: made.texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
}

const projected = new THREE.Vector3();

/**
 * 跟着 3D 位置走的网页元素（气泡、名牌、按钮）。内容三选一：children 写页面组件（由 qi3d/dom 渲染进浮层），
 * text 给纯文字，element 给一个现成的 DOM 节点。context 不跨进 children，要带的数据走属性或 store。
 * 默认不拦截鼠标；interactive 打开后浮层自己接收点击。
 */
export type HtmlProps = Omit<GroupProps, 'args' | 'children'> & {
  /** 内容三选一：children 写页面组件（由 qi3d/dom 渲染进浮层），text 给纯文字，element 给现成的节点 */
  children?: QiNode; text?: string; element?: HTMLElement; className?: string; style?: Partial<CSSStyleDeclaration>;
  center?: boolean; interactive?: boolean;
};
export function Html({ text, element, children, className, style, center = true, interactive = false, ...props }: HtmlProps): QiElement {
  const { canvas } = useThree();
  const ref = useRef<THREE.Group>(), page = useRef<PageRoot | null>(null);
  const el = useMemo(() => (typeof document === 'undefined' ? null : document.createElement('div')), []);

  useEffect(() => {
    const host = canvas?.parentElement;
    if (!el || !host) return;
    host.appendChild(el);
    return () => el.remove();
  }, [el, canvas]);

  useEffect(() => {
    if (!el) return;
    el.className = className ?? '';
    el.style.cssText = `position:absolute;left:0;top:0;will-change:transform;pointer-events:${interactive ? 'auto' : 'none'}`;
    Object.assign(el.style, style);
    if (children != null) {
      (page.current ??= createPage(el)).render(children);
      return;
    }
    if (page.current) { // 内容从组件换成了文字或节点
      page.current.unmount();
      page.current = null;
    }
    if (!element) el.textContent = text ?? '';
    else if (el.firstChild !== element || el.childNodes.length > 1) el.replaceChildren(element); // 没换就别重插：重插会让里面的按钮丢焦点
  });
  useEffect(() => () => page.current?.unmount(), []);

  useFrame((state) => {
    const g = ref.current;
    if (!el || !g) return;
    g.updateWorldMatrix(true, false);
    projected.setFromMatrixPosition(g.matrixWorld).project(state.camera);
    let shown = projected.z > -1 && projected.z < 1;
    // 不可见的，或整棵子树被 Suspense 暂时摘下来的，浮层也跟着藏
    for (let o: any = g; o && shown; o = o.parent) shown = o.visible && o.__qi?.attached !== false;
    el.style.display = shown ? '' : 'none';
    if (!shown) return;
    const x = (projected.x * 0.5 + 0.5) * state.size.width, y = (-projected.y * 0.5 + 0.5) * state.size.height;
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${center ? ' translate(-50%,-50%)' : ''}`;
  });

  return h('group', { ...props, ref });
}

const dummy = new THREE.Object3D();
const WHITE = new THREE.Color(1, 1, 1);
const ball = new THREE.Sphere();
const touched: number[] = [];

type Floats = ArrayLike<number> & { [i: number]: number };

/** 一个实例的包围球：几何的包围球按它的矩阵（m 里从 o 起的 16 个数）搬过去 */
function ballAt(m: Floats, o: number, g: THREE.Sphere): THREE.Sphere {
  const { x, y, z } = g.center;
  ball.center.set(
    m[o] * x + m[o + 4] * y + m[o + 8] * z + m[o + 12],
    m[o + 1] * x + m[o + 5] * y + m[o + 9] * z + m[o + 13],
    m[o + 2] * x + m[o + 6] * y + m[o + 10] * z + m[o + 14],
  );
  ball.radius = g.radius * Math.sqrt(Math.max(
    m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2],
    m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5] + m[o + 6] * m[o + 6],
    m[o + 8] * m[o + 8] + m[o + 9] * m[o + 9] + m[o + 10] * m[o + 10],
  ));
  return ball;
}

/** 整片实例的包围球：各实例球心的外接盒，再放大最大的那个半径。比 three 逐个合并快几倍，只会偏大不会漏 */
function boundAll(mesh: THREE.InstancedMesh, g: THREE.Sphere, n: number): void {
  const out = (mesh.boundingSphere ??= new THREE.Sphere());
  if (n === 0) return void out.makeEmpty();
  const m = mesh.instanceMatrix.array;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r = 0;
  for (let i = 0, o = 0; i < n; i++, o += 16) {
    const { center: c, radius } = ballAt(m, o, g);
    if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x;
    if (c.y < y0) y0 = c.y; if (c.y > y1) y1 = c.y;
    if (c.z < z0) z0 = c.z; if (c.z > z1) z1 = c.z;
    if (radius > r) r = radius;
  }
  out.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  out.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + r;
}

// 颜色写成字符串的要解析，一大片实例多半就那么几种颜色：解析过的记下来
// shortcut: 最多记 1024 种，满了整个清掉重来；颜色种类真有那么多时再换成按最近使用淘汰
const palette = new Map<string | number, THREE.Color>();
function paint(out: Floats, o: number, color: THREE.ColorRepresentation | undefined): void {
  let c = WHITE;
  if (color != null) {
    if ((color as THREE.Color).isColor) c = color as THREE.Color;
    else {
      const known = palette.get(color as string | number);
      if (known) c = known;
      else {
        if (palette.size >= 1024) palette.clear();
        palette.set(color as string | number, (c = new THREE.Color(color)));
      }
    }
  }
  out[o] = c.r; out[o + 1] = c.g; out[o + 2] = c.b;
}

function place(out: Floats, o: number, it: InstanceItem): void {
  const p = it.position, s = it.scale ?? 1;
  if (it.rotation === undefined) {
    // 没有旋转：矩阵就是缩放加平移，直接写，不用绕一圈欧拉角 → 四元数 → 矩阵
    const uniform = typeof s === 'number';
    out[o] = uniform ? s : s[0]; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0;
    out[o + 4] = 0; out[o + 5] = uniform ? s : s[1]; out[o + 6] = 0; out[o + 7] = 0;
    out[o + 8] = 0; out[o + 9] = 0; out[o + 10] = uniform ? s : s[2]; out[o + 11] = 0;
    out[o + 12] = p ? p[0] : 0; out[o + 13] = p ? p[1] : 0; out[o + 14] = p ? p[2] : 0; out[o + 15] = 1;
    return;
  }
  p ? dummy.position.fromArray(p) : dummy.position.set(0, 0, 0);
  dummy.rotation.fromArray(it.rotation);
  typeof s === 'number' ? dummy.scale.setScalar(s) : dummy.scale.fromArray(s);
  dummy.updateMatrix();
  dummy.matrix.toArray(out as number[], o);
}

/**
 * 成百上千个相同形体，一次绘制：
 * <Instances items={trees} onClick={(e) => pick(e.instanceId)}><coneGeometry /><meshStandardMaterial /></Instances>
 * items 每项：{ position, rotation, scale, color }，都可省。事件里的 e.instanceId 对应 items 的下标。
 * items 换了，只重写换了对象的那几项：要改一项就给它一个新对象，原地改不算。
 */
export interface InstanceItem { position?: Vec3; rotation?: Vec3; scale?: number | Vec3; color?: THREE.ColorRepresentation }
export type InstancesProps = Omit<NodeProps<typeof THREE.InstancedMesh>, 'args'> & {
  items: InstanceItem[];
  /** 容量上限；不给就按 items 数量自动取 2 的幂 */
  limit?: number;
};
export function Instances({ items, limit, children, ...props }: InstancesProps): QiElement {
  const ref = useRef<THREE.InstancedMesh>();
  const invalidate = useThree((s) => s.invalidate);
  // 容量按 2 的幂取，items 增减时不必每次重建
  const capacity = limit ?? Math.max(16, 2 ** Math.ceil(Math.log2(items.length || 1)));
  // 上次写进去的是哪个网格、每个位置上是哪一项
  // whole：整份数据还没交给显卡（刚建好，或者刚全部重写过）。这期间不能只报"改了哪几段"，不然整份的那次就丢了
  const written = useRef<{ mesh: THREE.InstancedMesh | null; items: InstanceItem[]; whole: boolean }>({ mesh: null, items: [], whole: true });

  useEffect(() => {
    const mesh = ref.current!;
    const n = Math.min(items.length, capacity);
    const last = written.current;
    if (last.mesh !== mesh) {
      // 容量变了，网格是新建的：全部重写
      last.mesh = mesh;
      last.items.length = 0;
      last.whole = true;
      mesh.instanceMatrix.onUpload(() => { last.whole = false; }); // 矩阵和颜色是同一趟交上去的
    }
    const seen = last.items, before = seen.length;
    if (!mesh.instanceColor) mesh.setColorAt(0, WHITE);
    const matrices = mesh.instanceMatrix, colors = mesh.instanceColor!;
    let changed = 0;
    touched.length = 0;
    for (let i = 0; i < n; i++) {
      const it = items[i];
      if (seen[i] === it) continue;
      seen[i] = it;
      place(matrices.array, i * 16, it);
      paint(colors.array, i * 3, it.color);
      if (changed++ < 32) touched.push(i);
    }
    seen.length = n;
    mesh.count = n;
    if (changed || n !== before) {
      // 包围球：射线检测和视锥裁剪都靠它
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (changed <= 32 && before > 0 && mesh.boundingSphere) {
        // 只动了几项：只把这几段交给显卡，包围球把它们并进去就行（只会偏大，不会漏）
        for (const i of touched) {
          if (!last.whole) {
            matrices.addUpdateRange(i * 16, 16);
            colors.addUpdateRange(i * 3, 3);
          }
          mesh.boundingSphere.union(ballAt(matrices.array, i * 16, geometry.boundingSphere!));
        }
      } else {
        last.whole = true;
        matrices.clearUpdateRanges();
        colors.clearUpdateRanges();
        boundAll(mesh, geometry.boundingSphere!, n);
      }
      if (changed) matrices.needsUpdate = colors.needsUpdate = true;
      invalidate();
    }
  }, [items, capacity]);

  return h('instancedMesh', { castShadow: true, receiveShadow: true, ...props, ref, args: [undefined, undefined, capacity] }, children);
}
