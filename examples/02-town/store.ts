// 镇子上跨组件的两样数据：是白天还是夜里、选中了哪间房子。页面上的按钮和 3D 里的房子共用它。
import { createStore } from 'qi3d';

type World = { night: boolean; selected: string | null; toggleNight(): void; select(id: string | null): void };

export const useWorld = createStore<World>((set) => ({
  night: false,
  selected: null,
  toggleNight: () => set((s) => ({ night: !s.night })),
  select: (selected) => set({ selected }),
}));
