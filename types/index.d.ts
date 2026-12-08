import type * as THREE from 'three';
import type { Key, QiElement, QiNode, RefProp } from './core';

// 元素、内建组件、hooks、store：和 SVG 入口共用
export * from './core';

export function extend(classes: Record<string, new (...args: any[]) => any>): void;

// ---------- 宿主元素的属性 ----------
export interface PointerEvent3D extends THREE.Intersection {
  /** 处理函数挂在哪个对象上（冒泡时与 object 不同） */
  eventObject: THREE.Object3D;
  nativeEvent: Event | null;
  pointer: THREE.Vector2;
  ray: THREE.Ray;
  camera: THREE.Camera;
  stopped: boolean;
  /** 同时挡住父级和更远处被射线穿到的对象 */
  stopPropagation(): void;
}
export interface EventHandlers {
  onClick?(e: PointerEvent3D): void;
  onDoubleClick?(e: PointerEvent3D): void;
  onContextMenu?(e: PointerEvent3D): void;
  onWheel?(e: PointerEvent3D): void;
  onPointerDown?(e: PointerEvent3D): void;
  onPointerUp?(e: PointerEvent3D): void;
  onPointerMove?(e: PointerEvent3D): void;
  onPointerOver?(e: PointerEvent3D): void;
  onPointerOut?(e: PointerEvent3D): void;
  onPointerEnter?(e: PointerEvent3D): void;
  onPointerLeave?(e: PointerEvent3D): void;
  onPointerMissed?(e: Event | null): void;
}

type MathInput<T> =
  T extends THREE.Color ? T | THREE.ColorRepresentation | number[] :
  T extends THREE.Vector2 | THREE.Vector3 | THREE.Vector4 | THREE.Euler | THREE.Quaternion | THREE.Matrix3 | THREE.Matrix4 ? T | number[] | number :
  T extends THREE.Layers ? T | number :
  T;

type AttachFn = (parent: any, self: any) => void | (() => void);

// ConstructorParameters 只认最后一个重载；Color 的常用写法是另一个重载，单独列出
type Args<C extends new (...args: any) => any> =
  C extends typeof THREE.Color ? [THREE.ColorRepresentation] | [number, number, number] | [] : ConstructorParameters<C>;
type Reserved = 'children' | 'args' | 'attach' | 'ref' | 'key' | 'dispose' | keyof EventHandlers;

export type NodeProps<C extends new (...args: any) => any> =
  { [K in Exclude<keyof InstanceType<C>, Reserved>]?: MathInput<InstanceType<C>[K]> }
  & EventHandlers
  & {
    /** 构造函数参数。变了会重建对象 */
    args?: Args<C>;
    /** 挂到父对象的哪个属性上；几何、材质、雾会自动判断 */
    attach?: string | AttachFn;
    ref?: RefProp<InstanceType<C>>;
    key?: Key;
    children?: QiNode;
    /** 传 null 表示卸载时不要自动 dispose */
    dispose?: null;
    /** 短横线直达嵌套属性：position-x、shadow-mapSize、material-color … */
    [nested: `${string}-${string}`]: any;
  };

/** <primitive> 的属性：除了下面几样，其余的原样设到 object 上 */
export interface PrimitiveProps extends EventHandlers {
  object: any; attach?: string | AttachFn; ref?: RefProp<any>; key?: Key; children?: QiNode;
  [prop: string]: any;
}

type ThreeNS = typeof THREE;
export type ThreeElements = {
  [K in keyof ThreeNS as ThreeNS[K] extends new (...args: any) => any ? Uncapitalize<K & string> : never]:
    ThreeNS[K] extends new (...args: any) => any ? NodeProps<ThreeNS[K]> : never;
} & {
  /** 把一个现成的 three 对象放进树里（不会被自动 dispose） */
  primitive: PrimitiveProps;
};

// ---------- 内建组件 ----------
export function createPortal(children: QiNode, container: THREE.Object3D): QiElement;

// ---------- Hooks ----------
export interface RootState {
  /** 渲染器；无渲染器模式下是 null */
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  canvas: HTMLCanvasElement | null;
  raycaster: THREE.Raycaster;
  /** 归一化设备坐标 */
  pointer: THREE.Vector2;
  clock: { elapsedTime: number; delta: number };
  size: { width: number; height: number };
  readonly frameloop: 'always' | 'demand' | 'never';
  /** 'demand' 模式下请求画下一帧 */
  invalidate(): void;
  /** 手动推进一帧（秒） */
  advance(delta?: number): void;
  set(partial: Partial<Pick<RootState, 'camera'>> & Record<string, any>): void;
  events: {
    fire(type: 'click' | 'dblclick' | 'contextmenu' | 'wheel' | 'pointerdown' | 'pointerup' | 'pointermove' | 'pointerleave', x: number, y: number, nativeEvent?: Event | null): void;
    connect(el: HTMLElement): void;
    disconnect(): void;
  };
}
export function useThree(): RootState;
export function useThree<T>(selector: (state: RootState) => T): T;
export function useFrame(callback: (state: RootState, delta: number) => void, priority?: number): void;

type LoaderLike<T> = new () => { loadAsync(url: string): Promise<T> };
export const useLoader: {
  <T>(Loader: LoaderLike<T>, url: string, configure?: (loader: any) => void): T;
  <T>(Loader: LoaderLike<T>, url: string[], configure?: (loader: any) => void): T[];
  preload(Loader: LoaderLike<any>, url: string | string[], configure?: (loader: any) => void): void;
  clear(Loader: LoaderLike<any>, url: string): void;
};

// ---------- 渲染根 ----------
export interface RootOptions {
  /** 相机属性（position、fov…）或现成的相机实例 */
  camera?: THREE.Camera | Record<string, any>;
  orthographic?: boolean;
  shadows?: boolean;
  /** 像素比，或 [最小, 最大]。默认 [1, 2] */
  dpr?: number | [number, number];
  /** always：每帧都画；demand：有变化才画；never：自己调 advance */
  frameloop?: 'always' | 'demand' | 'never';
  /** WebGLRenderer 参数、渲染器实例，或 (canvas) => 渲染器 */
  gl?: THREE.WebGLRendererParameters | { render: (...args: any[]) => any } | ((canvas: HTMLCanvasElement) => any);
  /** 关掉色调映射 */
  flat?: boolean;
  scene?: THREE.Scene;
  onCreated?(state: RootState): void;
  onPointerMissed?(event: Event | null): void;
}
export interface Root {
  state: RootState;
  render(element: QiNode): Root;
  unmount(): void;
}
/** target：容器元素、canvas，或一个 three 对象（无渲染器模式） */
export function createRoot(target: HTMLElement | THREE.Object3D, options?: RootOptions): Root;

/**
 * 页面树（qi3d/dom）里的一块 3D 画面：它自己是一个 <div>，children 画在里面的 three 渲染根上。
 * class、style 落在那个 <div> 上；其余就是 createRoot 的选项，只在建的时候读一次（onPointerMissed 随时可以换）。
 * 两棵树共用同一批 store；context 不跨过去。
 */
export function Canvas(props: RootOptions & { class?: string; style?: string | Record<string, string | number | null | undefined>; children?: QiNode }): QiElement;
