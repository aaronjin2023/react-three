// 搭到第几块了、出不出声：页面上的控件和 3D 里的积木都读写这里。
import { createStore } from 'qi3d';
import { MODEL } from './model.ts';

export const TOTAL = MODEL.length;

type Table = {
  /** 现在该有前几块 */
  built: number;
  sound: boolean;
  /** 搭到第 n 块（出界的收回来） */
  build(n: number): void;
  toggleSound(): void;
};

export const useTable = createStore<Table>((set, get) => ({
  built: 0,
  sound: true,
  build: (n) => set({ built: Math.max(0, Math.min(TOTAL, Math.round(n))) }),
  toggleSound: () => set({ sound: !get().sound }),
}));
