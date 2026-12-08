// 桌上跨组件的两样数据：纸片从下到上的顺序、这是第几次发牌。桌面和底下的工具条共用它，画面是它们的函数。
import { createStore } from 'qi3d/svg';
import { CARDS } from './data.ts';

type Table = { order: number[]; deals: number; raise(card: number): void; deal(): void };

export const useTable = createStore<Table>((set) => ({
  order: CARDS.map((_, i) => i),
  deals: 0, // 0：还没发，全叠在桌子中间
  raise: (card) => set((s) => (s.order.at(-1) === card ? s : { order: [...s.order.filter((c) => c !== card), card] })),
  deal: () => set((s) => ({ deals: s.deals + 1 })),
}));

if (typeof window !== 'undefined') Object.assign(window, { __desk: useTable }); // 调试入口：window.__desk.getState()
