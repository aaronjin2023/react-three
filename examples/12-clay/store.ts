// 一秒几格、手痕抖不抖：页面上的控件和 3D 里的定格都读写这里。
import { createStore } from 'qi3d';

export type Pace = 12 | 24 | 60;

type Garden = {
  fps: Pace;
  boil: boolean;
  setFps(fps: Pace): void;
  toggleBoil(): void;
};

export const useGarden = createStore<Garden>((set, get) => ({
  fps: 12,
  boil: true,
  setFps: (fps) => set({ fps }),
  toggleBoil: () => set({ boil: !get().boil }),
}));
