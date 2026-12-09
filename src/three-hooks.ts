// 只有 three 入口才有的 hooks：读渲染根、每帧回调、加载器。
import { suspend, useEffect, useReducer, useRef } from './hooks.ts';
import { currentInstance, nextHook } from './reconciler.ts';
import type { RootState } from './elements.ts';

const inc = (n: number) => n + 1;

/** 渲染根的状态：{ gl, scene, camera, size, clock, pointer, raycaster, invalidate, advance, set }。相机、尺寸变化会触发重渲染 */
export function useThree(): RootState;
export function useThree<T>(selector: (state: RootState) => T): T;
export function useThree(selector?: (state: RootState) => unknown): unknown {
  const { root } = currentInstance();
  const [, force] = useReducer(inc, 0);
  // 渲染时就订阅：同一轮里排在后面的副作用（比如 <Camera> 换相机）才不会被漏掉
  nextHook(() => ({ $$hook: true, cleanup: root.subscribe(force) }));
  return selector ? selector(root.state) : root.state;
}

/** 每帧回调 (state, delta)。priority > 0 表示接管渲染（自己调 gl.render） */
export function useFrame(callback: (state: RootState, delta: number) => void, priority = 0): void {
  const { root } = currentInstance();
  const ref = useRef(callback);
  ref.current = callback;
  useEffect(() => root.subscribeFrame(ref, priority), [root, priority]);
}

type LoaderLike<T> = new () => { loadAsync(url: string): Promise<T> };
type Configure = (loader: any) => void;

const loaderIds = new WeakMap<object, number>();
let loaderSeq = 0;
const loaderKey = (Loader: LoaderLike<any>, url: string): string => {
  if (!loaderIds.has(Loader)) loaderIds.set(Loader, ++loaderSeq);
  return `loader:${loaderIds.get(Loader)}:${url}`;
};
const loadOne = <T>(Loader: LoaderLike<T>, url: string, configure?: Configure): T =>
  suspend(loaderKey(Loader, url), () => {
    const loader = new Loader();
    configure?.(loader);
    return loader.loadAsync(url);
  });

function load<T>(Loader: LoaderLike<T>, url: string, configure?: Configure): T;
function load<T>(Loader: LoaderLike<T>, url: string[], configure?: Configure): T[];
function load<T>(Loader: LoaderLike<T>, url: string | string[], configure?: Configure): T | T[] {
  if (!Array.isArray(url)) return loadOne(Loader, url, configure);
  // 先把每个都发起，再统一等，避免一个个串行加载
  let pending: PromiseLike<unknown>[] | null = null;
  const out = url.map((u) => {
    try {
      return loadOne(Loader, u, configure);
    } catch (e: any) {
      if (typeof e?.then !== 'function') throw e;
      (pending ??= []).push(e);
      return undefined as T;
    }
  });
  if (pending) throw Promise.all(pending);
  return out;
}

/** useLoader(GLTFLoader, 'a.glb') 或传 url 数组。结果按 (Loader, url) 缓存 */
export const useLoader = Object.assign(load, {
  preload(Loader: LoaderLike<any>, url: string | string[], configure?: Configure): void {
    try {
      load(Loader, url as string, configure);
    } catch (e: any) {
      if (typeof e?.then !== 'function') throw e;
    }
  },
  clear: (Loader: LoaderLike<any>, url: string): void => suspend.clear(loaderKey(Loader, url)),
});
