// 这一场的数据：做哪个动作、摆几个。页面上的按钮写它，3D 里的队伍读它。
import { createStore } from 'qi3d';

export type Show = { animation: string; count: number; play(animation: string): void; line(count: number): void };

export const useShow = createStore<Show>((set) => ({
  animation: 'idle',
  count: 1,
  play: (animation) => set({ animation }),
  line: (count) => set({ count }),
}));
