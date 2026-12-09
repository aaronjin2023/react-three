// 跨组件的全局状态：const useGame = createStore((set, get) => ({ score: 0, add: () => set((s) => ({ score: s.score + 1 })) }))
import { currentInstance, nextHook, schedule } from './reconciler.ts';
import type { Inst } from './types.ts';

export interface Store<S> {
  (): S;
  <T>(selector: (state: S) => T): T;
  getState(): S;
  setState(partial: Partial<S> | ((state: S) => Partial<S>)): void;
  subscribe(listener: (state: S) => void): () => void;
  /**
   * 这个字段现在是不是等于 value。只在"是 / 不是"翻转时重渲染：
   * 一万行各自 `useList.is('selected', id)`，换选中项只叫醒变了的两行，不用把一万个选择函数都跑一遍
   */
  is<K extends keyof S>(key: K, value: S[K]): boolean;
}

/** 一个订阅：要么是组件（记着它的选择函数和上次选出来的值），要么是外面给的监听函数 */
interface Sub<S> {
  live: boolean;
  inst: Inst | null;
  selector: ((state: S) => unknown) | null;
  selected: unknown;
  listener: ((state: S) => void) | null;
}

/** is() 的一条订阅：哪个组件在问"key 是不是 value" */
interface Pick {
  inst: Inst;
  key: PropertyKey;
  value: unknown;
}

const identity = (s: unknown) => s;

export function createStore<S>(init: S | ((set: Store<S>['setState'], get: () => S) => S)): Store<S> {
  let state: S;
  // 订阅放数组里，退订只打个记号，攒多了再一起清：退订是 O(1)，通知时也不用先把整个名单拷一份
  let subs: Sub<S>[] = [];
  let dead = 0;
  let notifying = 0;

  // is() 的订阅按 字段 → 值 存，状态一变直接按新旧两个值去找人。一个值多半只有一个组件在问，那就不另建集合
  const picks = new Map<PropertyKey, Map<unknown, Pick | Set<Pick>>>();
  const join = (p: Pick): void => {
    let byValue = picks.get(p.key);
    if (!byValue) picks.set(p.key, (byValue = new Map()));
    const b = byValue.get(p.value);
    if (b === undefined) byValue.set(p.value, p);
    else if (b instanceof Set) b.add(p);
    else byValue.set(p.value, new Set([b, p]));
  };
  const leave = (p: Pick): void => {
    const byValue = picks.get(p.key);
    const b = byValue?.get(p.value);
    if (b === p) byValue!.delete(p.value);
    else if (b instanceof Set && b.delete(p) && b.size === 0) byValue!.delete(p.value);
  };
  const wake = (b: Pick | Set<Pick> | undefined): void => {
    if (b === undefined) return;
    if (b instanceof Set) for (const p of b) schedule(p.inst);
    else schedule(b.inst);
  };

  const get = () => state;
  const set = (partial: Partial<S> | ((state: S) => Partial<S>)): void => {
    const next = typeof partial === 'function' ? partial(state) : partial;
    if (Object.is(next, state)) return;
    const prev = state as any;
    state = next !== null && typeof next === 'object' && !Array.isArray(next) ? { ...state, ...next } : (next as S);
    for (const [key, byValue] of picks) {
      const a = prev?.[key], b = (state as any)?.[key];
      if (Object.is(a, b)) continue;
      wake(byValue.get(a));
      wake(byValue.get(b));
    }
    notifying++;
    try {
      // 这一轮里新来的订阅排在 n 之后，下一轮才通知
      for (let i = 0, n = subs.length; i < n; i++) {
        const s = subs[i];
        if (!s.live) continue;
        if (s.inst === null) s.listener!(state);
        else if (!Object.is(s.selector!(state), s.selected)) schedule(s.inst);
      }
    } finally {
      notifying--;
      tidy();
    }
  };
  // 通知到一半不能动名单；其余时候退订的攒过半就清掉
  const tidy = () => {
    if (notifying === 0 && dead > 32 && dead > subs.length >> 1) {
      subs = subs.filter((s) => s.live);
      dead = 0;
    }
  };
  const add = (sub: Sub<S>) => {
    subs.push(sub);
    return () => {
      if (!sub.live) return;
      sub.live = false;
      // 记号还要在名单里待一阵，别让它抓着已经卸掉的组件不放
      sub.inst = null;
      sub.selector = null;
      sub.listener = null;
      sub.selected = undefined;
      dead++;
      tidy();
    };
  };
  const subscribe = (listener: (state: S) => void) => add({ live: true, inst: null, selector: null, selected: undefined, listener });
  state = typeof init === 'function' ? (init as (set: Store<S>['setState'], get: () => S) => S)(set, get) : init;

  function useStore(selector: (state: S) => unknown = identity): unknown {
    const inst = currentInstance();
    // 渲染时就订阅，订阅里记的就是这次渲染用的选择函数和选出来的值：之后 store 一变，直接拿它比
    const hk = nextHook(() => {
      const sub: Sub<S> = { live: true, inst, selector, selected: undefined, listener: null };
      return { $$hook: true, sub, cleanup: add(sub) };
    });
    const selected = selector(state);
    hk.sub.selector = selector;
    hk.sub.selected = selected;
    return selected;
  }
  function is(key: PropertyKey, value: unknown): boolean {
    const inst = currentInstance();
    const hk = nextHook(() => {
      const pick: Pick = { inst, key, value };
      join(pick);
      return { $$hook: true, pick, cleanup: () => leave(pick) };
    });
    const pick: Pick = hk.pick;
    if (pick.key !== key || !Object.is(pick.value, value)) {
      leave(pick); // 问的东西变了（比如这一行换了 id）：换个位置登记
      pick.key = key;
      pick.value = value;
      join(pick);
    }
    return Object.is((state as any)?.[key], value);
  }
  return Object.assign(useStore, { getState: get, setState: set, subscribe, is }) as unknown as Store<S>;
}
