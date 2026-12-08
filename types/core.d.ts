// 3D 入口和 SVG 入口共用的部分：元素、内建组件、hooks、store。这里不出现任何一种宿主的类型。

// ---------- 元素 ----------
export type Key = string | number;
export interface QiElement<P = any> { $$qi: true; type: any; key: Key | null; props: P }
export type QiNode = QiElement | QiNode[] | string | number | boolean | null | undefined;
export type Component<P = {}> = ((props: P) => QiNode) & { displayName?: string };
export type ElementType = string | ((props: any) => QiNode);

export interface Ref<T> { current: T }
export type RefProp<T> = { current: T | null | undefined } | ((value: T | null) => void);

export function h(type: ElementType, props?: Record<string, any> | null, ...children: QiNode[]): QiElement;
export function jsx(type: ElementType, props: Record<string, any>, key?: Key): QiElement;
export const Fragment: Component<{ children?: QiNode }>;
export function isElement(value: unknown): value is QiElement;
/** 不用构建工具时的写法：const { mesh, boxGeometry } = tags */
export const tags: Record<string, (props?: Record<string, any> | QiNode, ...children: QiNode[]) => QiElement>;

// ---------- 内建组件 ----------
// 这几个内建组件运行时是标记对象而不是函数；按组件声明，JSX 才能推出属性
export const Suspense: Component<{ fallback?: QiNode; children?: QiNode }>;
export const ErrorBoundary: Component<{
  fallback?: QiNode | ((error: any, reset: () => void) => QiNode);
  onError?(error: any): void;
  children?: QiNode;
}>;
/** 立刻把排队中的更新和副作用跑完 */
export function flush(): void;

// ---------- Hooks ----------
export type SetState<S> = (value: S | ((prev: S) => S)) => void;
export function useState<S>(initial: S | (() => S)): [S, SetState<S>];
export function useState<S = undefined>(): [S | undefined, SetState<S | undefined>];
export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, (action: A) => void];
export function useReducer<S, A, I>(reducer: (state: S, action: A) => S, initialArg: I, init: (arg: I) => S): [S, (action: A) => void];
export function useRef<T>(initial: T): Ref<T>;
export function useRef<T>(initial: T | null): Ref<T | null>;
export function useRef<T = undefined>(): Ref<T | undefined>;
export function useMemo<T>(factory: () => T, deps: readonly unknown[]): T;
export function useCallback<T extends (...args: any[]) => any>(fn: T, deps: readonly unknown[]): T;
export function useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void;
export const useLayoutEffect: typeof useEffect;

export interface Context<T> { defaultValue: T; Provider: Component<{ value: T; children?: QiNode }> }
export function createContext<T>(defaultValue: T): Context<T>;
export function useContext<T>(context: Context<T>): T;
export function memo<P>(component: (props: P) => QiNode, areEqual?: (prev: P, next: P) => boolean): Component<P>;
/** 通用的"没好就挂起"：结果按 key 缓存 */
export const suspend: { <T>(key: string, load: () => T | Promise<T>): T; clear(key?: string): void };

// ---------- 全局状态 ----------
export interface Store<S> {
  (): S;
  <T>(selector: (state: S) => T): T;
  getState(): S;
  setState(partial: Partial<S> | ((state: S) => Partial<S>)): void;
  subscribe(listener: (state: S) => void): () => void;
}
export function createStore<S>(init: S | ((set: Store<S>['setState'], get: () => S) => S)): Store<S>;
