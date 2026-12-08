// 流程工坊的状态：流程本身（怎么走是 model.ts 的规则）、选中的那一步、出不出纸声。
// 院子里的纸屋和页面上的纸条读写的是同一份；每一步的模式一改就存回浏览器本地。
import { createStore } from 'qi3d';
import { STEPS, createFlow, modesOf, sanitizeModes } from './model.ts';
import type { Flow, Modes } from './model.ts';

const KEY = 'qi3d-flow-v1';
function loadModes(): Modes {
  try {
    return sanitizeModes(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return {}; // 存的东西坏了，或者浏览器不给读：用流程自带的模式
  }
}
function save(modes: string) {
  try {
    localStorage.setItem(KEY, modes);
    return true;
  } catch {
    return false;
  }
}

type FlowStore = {
  flow: Flow;
  /** 选中的那一步的 id */
  selected: string | null;
  /** 翻折出不出纸声 */
  sound: boolean;
  /** 最近一次改模式没存上（浏览器不让写本地存储） */
  unsaved: boolean;
  /** 照 model.ts 的一条规则改流程：act(start)、act(setMode, id, mode)…… */
  act<A extends unknown[]>(fn: (flow: Flow, ...args: A) => Flow, ...args: A): void;
  select(id: string | null): void;
  toggleSound(): void;
};

export const useFlow = createStore<FlowStore>((set, get) => {
  const flow = createFlow(STEPS, loadModes());
  let saved = JSON.stringify(modesOf(flow));
  return {
    flow,
    selected: null,
    sound: true,
    unsaved: false,
    act(fn, ...args) {
      const { flow } = get(), next = fn(flow, ...args);
      if (next === flow) return;
      // 跑着的时候每帧都会来：步骤没换（只是钟在走）就不用看模式变没变
      const modes = next.steps === flow.steps ? saved : JSON.stringify(modesOf(next));
      if (modes === saved) return set({ flow: next });
      saved = modes;
      set({ flow: next, unsaved: !save(modes) });
    },
    select: (id) => set({ selected: id }),
    toggleSound: () => set({ sound: !get().sound }),
  };
});

if (typeof window !== 'undefined') Object.assign(window, { __flow: useFlow }); // 调试入口：window.__flow.getState()
