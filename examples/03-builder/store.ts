// 积木的数据：一个数组就是整个场景，加一项多一块，删一项少一块。页面上的调色板和 3D 里的积木地都读写它。
import { createStore } from 'qi3d';

export type Cell = [x: number, y: number, z: number];
export type Block = { key: string; cell: Cell; color: string };

export const PALETTE = ['#e5482d', '#f2b134', '#3a8f7b', '#2f5bea', '#f3f1ea', '#15171a'];
/** 地面从 -HALF 格到 HALF 格，最高砌到 TOP 层 */
export const HALF = 8, TOP = 12;
export const keyOf = (cell: Cell) => cell.join(',');

const START: Block[] = ([
  [-1, 0, -1], [0, 0, -1], [1, 0, -1], [-1, 0, 0], [1, 0, 0], [-1, 0, 1], [0, 0, 1], [1, 0, 1],
  [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1], [-1, 2, -1], [0, 2, -1], [1, 2, -1], [-1, 2, 1], [0, 2, 1], [1, 2, 1], [-1, 2, 0], [1, 2, 0],
] satisfies Cell[]).map((cell, i) => ({ key: keyOf(cell), cell, color: PALETTE[[0, 1, 4][i % 3]] }));

type Build = {
  /** 手里拿的颜色 */
  color: string;
  blocks: Block[];
  pick(color: string): void;
  /** 在这一格砌一块；出了界或者已经有了就不砌 */
  add(cell: Cell): void;
  remove(cell: Cell): void;
  clear(): void;
};

export const useBuild = createStore<Build>((set, get) => ({
  color: PALETTE[0],
  blocks: START,
  pick: (color) => set({ color }),
  add(cell) {
    const key = keyOf(cell);
    const { blocks, color } = get();
    if (Math.abs(cell[0]) > HALF || Math.abs(cell[2]) > HALF || cell[1] < 0 || cell[1] > TOP) return;
    if (blocks.some((b) => b.key === key)) return;
    set({ blocks: [...blocks, { key, cell, color }] });
  },
  remove: (cell) => set({ blocks: get().blocks.filter((b) => b.key !== keyOf(cell)) }),
  clear: () => set({ blocks: [] }),
}));
