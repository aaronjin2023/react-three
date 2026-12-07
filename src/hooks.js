// Hooks：语义照 React，名字也照 React。
import { currentInstance, nextHook, queueEffect, schedule } from './reconciler.js';

const changed = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));

export function useReducer(reducer, initialArg, init) {
  const inst = currentInstance();
  const hk = nextHook(() => {
    const s = { value: init ? init(initialArg) : initialArg, reducer };
    s.dispatch = (action) => {
      const next = s.reducer(s.value, action);
      if (Object.is(next, s.value)) return;
      s.value = next;
      schedule(inst);
    };
    return s;
  });
  hk.reducer = reducer;
  return [hk.value, hk.dispatch];
}

const stateReducer = (s, a) => (typeof a === 'function' ? a(s) : a);
const lazy = (v) => (typeof v === 'function' ? v() : v);
export const useState = (initial) => useReducer(stateReducer, initial, lazy);

export function useRef(initial) {
  currentInstance();
  return nextHook(() => ({ current: initial }));
}

export function useMemo(factory, deps) {
  currentInstance();
  const hk = nextHook(() => ({ deps: null, value: undefined, fresh: true }));
  if (hk.fresh || changed(hk.deps, deps)) {
    hk.value = factory();
    hk.deps = deps;
    hk.fresh = false;
  }
  return hk.value;
}

export const useCallback = (fn, deps) => useMemo(() => fn, deps);

// 副作用在本轮场景图改完之后同步执行（此时 ref 已就位），所以 useLayoutEffect 与它等价。
// 一轮之内：子组件先于父组件；先跑完所有清理，再跑新的副作用。
export function useEffect(effect, deps) {
  const inst = currentInstance();
  const hk = nextHook(() => ({ $$hook: true, deps: null, cleanup: null, effect: null, fresh: true, queued: false }));
  hk.effect = effect; // 排队期间又渲染了一次的话，跑最新的那个
  if (!hk.fresh && deps && !changed(hk.deps, deps)) return;
  hk.fresh = false;
  hk.deps = deps;
  if (hk.queued) return;
  hk.queued = true;
  queueEffect(inst, hk);
}
export const useLayoutEffect = useEffect;

export function createContext(defaultValue) {
  const ctx = { defaultValue };
  ctx.Provider = { $$kind: 'provider', ctx };
  return ctx;
}

export function useContext(ctx) {
  const inst = currentInstance();
  const hk = nextHook(() => {
    let p = inst.parent;
    while (p && p.type !== ctx.Provider) p = p.parent;
    p?.subs.add(inst);
    return { $$hook: true, provider: p, cleanup: p ? () => p.subs.delete(inst) : null };
  });
  return hk.provider ? hk.provider.props.value : ctx.defaultValue;
}

const shallowEqual = (a, b) => {
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]));
};

/** props 浅比较相同就跳过重渲染 */
export function memo(Component, areEqual = shallowEqual) {
  const Memo = (props) => Component(props);
  Memo.__memo = areEqual;
  Memo.displayName = Component.displayName || Component.name;
  return Memo;
}

const inc = (n) => n + 1;

/** 渲染根的状态：{ gl, scene, camera, size, clock, pointer, raycaster, invalidate, advance, set }。相机、尺寸变化会触发重渲染 */
export function useThree(selector) {
  const { root } = currentInstance();
  const [, force] = useReducer(inc, 0);
  // 渲染时就订阅：同一轮里排在后面的副作用（比如 <Camera> 换相机）才不会被漏掉
  nextHook(() => ({ $$hook: true, cleanup: root.subscribe(force) }));
  return selector ? selector(root.state) : root.state;
}

/** 每帧回调 (state, delta)。priority > 0 表示接管渲染（自己调 gl.render） */
export function useFrame(callback, priority = 0) {
  const { root } = currentInstance();
  const ref = useRef(callback);
  ref.current = callback;
  useEffect(() => root.subscribeFrame(ref, priority), [root, priority]);
}

// ---- 异步资源：没好就抛 promise，交给最近的 <Suspense> ----
const cache = new Map();

export function suspend(key, load) {
  let e = cache.get(key);
  if (!e) {
    e = { status: 0 };
    e.promise = Promise.resolve().then(load).then(
      (v) => { e.status = 1; e.value = v; },
      (err) => { e.status = 2; e.error = err; },
    );
    cache.set(key, e);
  }
  if (e.status === 1) return e.value;
  if (e.status === 2) throw e.error;
  throw e.promise;
}
suspend.clear = (key) => (key === undefined ? cache.clear() : cache.delete(key));

const loaderIds = new WeakMap();
let loaderSeq = 0;
const loaderKey = (Loader, url) => {
  if (!loaderIds.has(Loader)) loaderIds.set(Loader, ++loaderSeq);
  return `loader:${loaderIds.get(Loader)}:${url}`;
};
const loadOne = (Loader, url, configure) =>
  suspend(loaderKey(Loader, url), () => {
    const loader = new Loader();
    configure?.(loader);
    return loader.loadAsync(url);
  });

/** useLoader(GLTFLoader, 'a.glb') 或传 url 数组。结果按 (Loader, url) 缓存 */
export function useLoader(Loader, url, configure) {
  if (!Array.isArray(url)) return loadOne(Loader, url, configure);
  // 先把每个都发起，再统一等，避免一个个串行加载
  let pending = null;
  const out = url.map((u) => {
    try {
      return loadOne(Loader, u, configure);
    } catch (e) {
      if (typeof e?.then !== 'function') throw e;
      (pending ??= []).push(e);
    }
  });
  if (pending) throw Promise.all(pending);
  return out;
}
useLoader.preload = (Loader, url, configure) => {
  try {
    useLoader(Loader, url, configure);
  } catch (e) {
    if (typeof e?.then !== 'function') throw e;
  }
};
useLoader.clear = (Loader, url) => suspend.clear(loaderKey(Loader, url));
