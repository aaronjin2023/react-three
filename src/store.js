// 跨组件的全局状态：const useGame = createStore((set, get) => ({ score: 0, add: () => set((s) => ({ score: s.score + 1 })) }))
import { useEffect, useReducer, useRef } from './hooks.js';

const inc = (n) => n + 1;
const identity = (s) => s;

export function createStore(init) {
  let state;
  const subs = new Set();
  const get = () => state;
  const set = (partial) => {
    const next = typeof partial === 'function' ? partial(state) : partial;
    if (Object.is(next, state)) return;
    state = next !== null && typeof next === 'object' && !Array.isArray(next) ? { ...state, ...next } : next;
    for (const fn of [...subs]) fn(state);
  };
  const subscribe = (fn) => {
    subs.add(fn);
    return () => subs.delete(fn);
  };
  state = typeof init === 'function' ? init(set, get) : init;

  function useStore(selector = identity) {
    const [, force] = useReducer(inc, 0);
    const selected = selector(state);
    const ref = useRef();
    ref.current = { selector, selected };
    useEffect(() => {
      const check = () => {
        if (!Object.is(ref.current.selector(state), ref.current.selected)) force();
      };
      check(); // 渲染和订阅之间可能已经变了
      return subscribe(check);
    }, []);
    return selected;
  }
  useStore.getState = get;
  useStore.setState = set;
  useStore.subscribe = subscribe;
  return useStore;
}
