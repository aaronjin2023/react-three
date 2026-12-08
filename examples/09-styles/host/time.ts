// 时间：这一局的秒表、每帧回调、一段过程走到第几步，还有"减少动效"的开关。
import { createContext, useContext, useEffect, useFrame, useState, useThree } from 'qi3d';

/** 减少动效的开关，由画廊最外层提供（见 gallery.tsx） */
export const Still = createContext(false);

/** 为真时别动：场景直接停在落定的姿势 */
export const useStill = () => useContext(Still);

/** 跟着一条媒体查询走的真假值 */
export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const media = matchMedia(query);
    const sync = () => setMatches(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, [query]);
  return matches;
}

/** 这一局的秒表：返回 now()。点按的处理函数用它记下"这是第几秒的事"，和 useTick 里的 t 是同一个钟 */
export function useNow() {
  const clock = useThree((state) => state.clock);
  return () => clock.elapsedTime;
}

/** 每帧回调 fn(t, still)：t 是这一局过了多少秒；still 为真时别动，停在落定的姿势 */
export function useTick(fn: (t: number, still: boolean) => void) {
  const still = useStill();
  useFrame(({ clock }) => fn(clock.elapsedTime, still));
}

/**
 * 一段按时间走的过程现在走到第几步。since 是它开始的时刻（null：还没开始），marks 是每一步在开始后第几秒走完。
 * 返回 0 到 marks.length，全走完就是 marks.length；只在换步的那一帧重渲染。减少动效时一开始就算走完。
 */
export function useSteps(since: number | null | undefined, marks: readonly number[]) {
  const still = useStill();
  const [reached, setReached] = useState({ since, step: 0 });
  const step = reached.since === since ? reached.step : 0; // 换了一段过程，上一段数到哪就不算了
  useFrame(({ clock }) => {
    if (since == null) return;
    const age = clock.elapsedTime - since;
    const now = still ? marks.length : marks.filter((mark) => age >= mark).length;
    if (now !== step) setReached({ since, step: now });
  });
  return step;
}
