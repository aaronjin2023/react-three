// 三个入口共用的类型：元素、组件、ref，以及协调器和宿主之间的约定。这里不出现任何一种宿主的类型。

// ---------- 元素 ----------
export type Key = string | number;
export interface QiElement<P = any> { $$qi: true; type: any; key: Key | null; props: P }
export type QiNode = QiElement | QiNode[] | string | number | boolean | null | undefined;
export type Component<P = {}> = ((props: P) => QiNode) & { displayName?: string };
export type ElementType = string | ((props: any) => QiNode);

export interface Ref<T> { current: T }
export type RefProp<T> = { current: T | null | undefined } | ((value: T | null) => void);

export type Props = Record<string, any>;

// ---------- 协调器内部 ----------
/** 实例：元素树里每个位置上活着的那一个。字段在挂载时一次建齐，引擎才能把它们当同一种形状的对象 */
export interface Inst {
  type: any;
  /** 0 宿主 1 组件 2 Suspense 3 ErrorBoundary 4 Portal 5 Provider */
  kind: number;
  key: Key | null;
  props: Props;
  vnode: QiElement | null;
  parent: Inst | null;
  root: RootLike;
  depth: number;
  hostParent: any;
  children: (Inst | null)[];
  /** 在 parent.children 里排第几 */
  index: number;
  /** parent 正在逐个挂子节点时，它后面第一个已经有实例的位置（只有讲先后的宿主用） */
  scan: number;
  /** 上一次被哪一轮配对认领 */
  seen: number;
  hooks: any[] | null;
  fx: any[] | null;
  obj: any;
  handlers: Record<string, any> | null;
  /** 特殊的拆法（attach 写成函数、或挂到父对象的某个属性上）；一般的拆法归宿主的 detach */
  detach: (() => void) | null;
  dirty: boolean;
  mounted: boolean;
  attached: boolean;
  suspended: boolean;
  // 下面这些只有个别种类的实例才有
  boundary?: Inst | null;
  pending?: Set<Inst>;
  hiding?: boolean;
  rendering?: boolean;
  deferred?: { inst: Inst; hk: any }[] | null;
  caught?: unknown;
  reset?: () => void;
  subs?: Set<Inst>;
  pristine?: any;
  text?: string | null;
}

/** 宿主：协调器不认识 three、SVG、DOM，全靠根带进来的这几个函数 */
export interface Host {
  /** 兄弟先后有意义（SVG 的叠放次序、DOM 的文档顺序） */
  ordered?: boolean;
  /** 有文本节点（DOM） */
  text?: boolean;
  createObject(type: string, props: Props, hostParent: any): any;
  needsRecreate(prev: Props, next: Props, type: string): boolean;
  applyProps(inst: Inst, prev: Props, next: Props): void;
  /** 把对象接到宿主父级上，before 是排在它后面的那个对象（null 是末尾） */
  attach(inst: Inst, before: any): void;
  /** 一般的拆法：把对象从宿主父级上拿下来 */
  detach(inst: Inst): void;
  disposeObject(inst: Inst, owned: boolean): void;
  /** 一个宿主节点的子节点都落定之后 */
  settle?(inst: Inst): void;
  /** 一批卸载做完之后收尾 */
  sweep?(): void;
}

export interface RootLike {
  host: Host;
  invalidate(): void;
  [extra: string]: any;
}
