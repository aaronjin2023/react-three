// Hooks：语义照 React，名字也照 React。和宿主无关的都在这里；useThree / useFrame / useLoader 在 three-hooks.ts。
import { currentInstance, nextHook, queueEffect, schedule } from './reconciler.ts';
import type { Component, Inst, QiNode, Ref } from './types.ts';

type Deps = readonly unknown[];

function changed(a: Deps | null | undefined, b: Deps | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return true;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return true;
  return false;
}

export type SetState<S> = (value: S | ((prev: S) => S)) => void;

export function useReducer<S, A>(reducer: (state: S, action: A) => S, initialState: S): [S, (action: A) => void];
export function useReducer<S, A, I>(reducer: (state: S, action: A) => S, initialArg: I, init: (arg: I) => S): [S, (action: A) => void];
export function useReducer(reducer: (state: any, action: any) => any, initialArg: any, init?: (arg: any) => any): [any, (action: any) => void] {
  const inst = currentInstance();
  const hk = nextHook(() => {
    const s = { value: init ? init(initialArg) : initialArg, reducer, dispatch: (action: any) => {
      const next = s.reducer(s.value, action);
      if (Object.is(next, s.value)) return;
      s.value = next;
      schedule(inst);
    } };
    return s;
  });
  hk.reducer = reducer;
  return [hk.value, hk.dispatch];
}

const stateReducer = (s: any, a: any) => (typeof a === 'function' ? a(s) : a);
const lazy = (v: any) => (typeof v === 'function' ? v() : v);

export function useState<S>(initial: S | (() => S)): [S, SetState<S>];
export function useState<S = undefined>(): [S | undefined, SetState<S | undefined>];
export function useState(initial?: unknown): [any, SetState<any>] {
  return useReducer(stateReducer, initial, lazy);
}

export function useRef<T>(initial: T): Ref<T>;
export function useRef<T>(initial: T | null): Ref<T | null>;
export function useRef<T = undefined>(): Ref<T | undefined>;
export function useRef(initial?: unknown): Ref<unknown> {
  currentInstance();
  return nextHook(() => ({ current: initial }));
}

export function useMemo<T>(factory: () => T, deps: Deps): T {
  currentInstance();
  const hk = nextHook(() => ({ deps: null as Deps | null, value: undefined as T, fresh: true }));
  if (hk.fresh || changed(hk.deps, deps)) {
    hk.value = factory();
    hk.deps = deps;
    hk.fresh = false;
  }
  return hk.value;
}

export const useCallback = <T extends (...args: any[]) => any>(fn: T, deps: Deps): T => useMemo(() => fn, deps);

// 副作用在本轮场景图改完之后同步执行（此时 ref 已就位），所以 useLayoutEffect 与它等价。
// 一轮之内：子组件先于父组件；先跑完所有清理，再跑新的副作用。
export function useEffect(effect: () => void | (() => void), deps?: Deps): void {
  const inst = currentInstance();
  const hk = nextHook(() => ({ $$hook: true, deps: null as Deps | null | undefined, cleanup: null, effect, fresh: true, queued: false }));
  hk.effect = effect; // 排队期间又渲染了一次的话，跑最新的那个
  if (!hk.fresh && deps && !changed(hk.deps, deps)) return;
  hk.fresh = false;
  hk.deps = deps;
  if (hk.queued) return;
  hk.queued = true;
  queueEffect(inst, hk);
}
export const useLayoutEffect = useEffect;

export interface Context<T> { defaultValue: T; Provider: Component<{ value: T; children?: QiNode }> }

export function createContext<T>(defaultValue: T): Context<T> {
  const ctx = { defaultValue } as Context<T>;
  ctx.Provider = { $$kind: 'provider', ctx } as unknown as Context<T>['Provider'];
  return ctx;
}

export function useContext<T>(ctx: Context<T>): T {
  const inst = currentInstance();
  const hk = nextHook(() => {
    let p: Inst | null = inst.parent;
    while (p && p.type !== ctx.Provider) p = p.parent;
    p?.subs!.add(inst);
    return { $$hook: true, provider: p, cleanup: p ? () => void p!.subs!.delete(inst) : null };
  });
  return hk.provider ? hk.provider.props.value : ctx.defaultValue;
}

const shallowEqual = (a: any, b: any): boolean => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]));
};

/**
 * 自己定"属性算不算变了"。不包也行：属性逐项相同（数组看内容）的组件本来就不重渲染；
 * 要按别的规矩比（比如只看 id）才需要它。
 */
export function memo<P>(component: (props: P) => QiNode, areEqual: (prev: P, next: P) => boolean = shallowEqual): Component<P> {
  const Memo = ((props: P) => component(props)) as Component<P> & { __memo: typeof areEqual };
  Memo.__memo = areEqual;
  Memo.displayName = (component as Component<P>).displayName || component.name;
  return Memo;
}

// ---- 异步资源：没好就抛 promise，交给最近的 <Suspense> ----
interface Entry { status: 0 | 1 | 2; promise?: Promise<void>; value?: unknown; error?: unknown }
const cache = new Map<string, Entry>();

function suspendOn<T>(key: string, load: () => T | Promise<T>): T {
  let e = cache.get(key);
  if (!e) {
    const entry: Entry = { status: 0 };
    entry.promise = Promise.resolve().then(load).then(
      (v) => { entry.status = 1; entry.value = v; },
      (err) => { entry.status = 2; entry.error = err; },
    );
    cache.set(key, (e = entry));
  }
  if (e.status === 1) return e.value as T;
  if (e.status === 2) throw e.error;
  throw e.promise;
}

/** 通用的"没好就挂起"：结果按 key 缓存 */
export const suspend: { <T>(key: string, load: () => T | Promise<T>): T; clear(key?: string): void } = Object.assign(suspendOn, {
  clear: (key?: string): void => void (key === undefined ? cache.clear() : cache.delete(key)),
});
