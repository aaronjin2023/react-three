// 机械蜻蜓跨组件的状态：页面上的滑块、按钮和 3D 里的七十来个零件读写的是同一份。
import { createStore } from 'qi3d';

type Rig = {
  /** 现在拆到几成：0 装好，1 拆开 */
  explode: number;
  /** 要拆到几成；explode 朝它匀速走 */
  target: number;
  flap: boolean;
  /** 镜头自己绕着转 */
  turn: boolean;
  /** 单独拔出来的零件 */
  pulled: Record<string, boolean>;
  /** 一共多少个零件：零件装上时自己报到 */
  parts: number;
  /** 直接拆到这儿（滑块） */
  setExplode(value: number): void;
  /** 朝另一头走，单独拔出来的都装回去（按钮） */
  toggle(): void;
  /** 装起来 */
  assemble(): void;
  toggleFlap(): void;
  toggleTurn(): void;
  /** 点一下单独拔出来，再点一下装回去 */
  pull(id: string): void;
  /** 单独拔出来的全部装回去 */
  restore(): void;
  /** 过了 dt 秒：explode 朝 target 走一步 */
  step(dt: number): void;
  /** 多了（+1）或少了（-1）一个零件 */
  enlist(change: number): void;
};

const SECONDS = 2.2; // 从装好走到拆开要多久

export const useRig = createStore<Rig>((set, get) => ({
  explode: 1,
  target: 1,
  flap: true,
  turn: true,
  pulled: {},
  parts: 0,
  setExplode: (value) => set({ explode: value, target: value }),
  toggle: () => set({ target: get().target > 0.5 ? 0 : 1, pulled: {} }),
  assemble: () => set({ target: 0 }),
  toggleFlap: () => set({ flap: !get().flap }),
  toggleTurn: () => set({ turn: !get().turn }),
  pull: (id) => set({ pulled: { ...get().pulled, [id]: !get().pulled[id] } }),
  restore: () => set({ pulled: {} }),
  step(dt) {
    const { explode, target } = get();
    if (explode === target) return;
    const stride = dt / SECONDS;
    set({ explode: Math.abs(target - explode) <= stride ? target : explode + Math.sign(target - explode) * stride });
  },
  enlist: (change) => set({ parts: get().parts + change }),
}));
