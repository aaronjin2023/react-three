// 每个小场景共用的一局：数到 goal 就算完成，点错了给一句提示。不碰 DOM，test/styles.test.js 测的就是它。
// 规则照 Game-Anything 风格包的示例宿主（_shared/sample.mjs，MIT，见上一级的 README）。
import { createStore } from 'qi3d';

export const W = 960, H = 560; // 每个场景都按这块画面来摆

/** 系统要求减少动效：场景停在落定的姿势，结果也不等动作落定 */
export const CALM = '(prefers-reduced-motion: reduce)';
const calm = () => typeof matchMedia === 'function' && matchMedia(CALM).matches;

const SETTLE = 470; // 最后一下的动作落定了再出结果（毫秒）
const NOTICE = 1050; // 点错的那句话留多久

/**
 * 一局的状态：
 *   count / goal  进度
 *   status        'playing' 进行中 → 'settling' 已经分出结果、等最后的动作落定 → 'over' 结果出来了，可以再玩
 *   hint          画面底下那行提示
 *   toast         画面中间的一句话 { text, tone }（tone：'success' 或 'danger'），没有就是 null
 * 改状态只走 actions；组件里用 useRound() 拿。
 */
export type Tone = 'success' | 'danger';
export type Toast = { text: string; tone: Tone };
export type Status = 'playing' | 'settling' | 'over';

export type Actions = {
  begin(round: { goal: number; hint: string; win: string }): void;
  progress(n: number, win?: string): void;
  lose(text: string): void;
  miss(text: string): void;
  notice(text?: string, tone?: Tone): void;
  hint(text: string): void;
};

export type Game = {
  count: number;
  goal: number;
  status: Status;
  hint: string;
  win: string;
  toast: Toast | null;
  actions: Actions;
};

export const useGame = createStore<Game>((set, get) => {
  let fading: ReturnType<typeof setTimeout> | undefined; // 到点收掉那句话的定时器
  const show = (toast: Toast | null) => {
    clearTimeout(fading);
    set({ toast });
  };
  return {
    count: 0, goal: 1, status: 'playing', hint: '', win: '', toast: null,
    actions: {
      /** 开一局 */
      begin({ goal, hint, win }) {
        show(null);
        set({ count: 0, goal, status: 'playing', hint, win });
      },
      /** 进度到了 n。到 goal 这一局就结束，之后的点按都不再算；结果默认是开局给的那句，win 可以换一句 */
      progress(n, win = get().win) {
        if (get().status !== 'playing') return;
        if (n !== get().goal) return set({ count: n });
        set({ count: n, status: 'settling' });
        setTimeout(() => {
          show({ text: win, tone: 'success' });
          set({ status: 'over' });
        }, calm() ? 0 : SETTLE);
      },
      /** 这一局没成：马上结束，说一句为什么 */
      lose(text) {
        if (get().status !== 'playing') return;
        show({ text, tone: 'danger' });
        set({ status: 'over' });
      },
      /** 点错了：说一句为什么，过一会儿自己收掉 */
      miss(text) {
        show({ text, tone: 'danger' });
        fading = setTimeout(() => { if (get().status !== 'over') set({ toast: null }); }, NOTICE);
      },
      /** 换一句留着不收的话；不给 text 就把现在这句收掉 */
      notice(text, tone = 'success') {
        show(text ? { text, tone } : null);
      },
      /** 换底下那行提示 */
      hint(text) {
        set({ hint: text });
      },
    },
  };
});

/** 这一局能做的事：{ progress, lose, miss, notice, hint }。这个对象一直是同一个，拿它不会引起重渲染 */
export const useRound = () => useGame((game) => game.actions);
