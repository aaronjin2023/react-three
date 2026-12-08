// 落在整个窗口上的事件（键盘）。
import { useEffect, useRef } from 'qi3d';

/** 给窗口挂一个事件。处理函数每次渲染都换成最新的，不用重挂 */
export function useWindowEvent<K extends keyof WindowEventMap>(type: K, handler: (event: WindowEventMap[K]) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const listen = (event: WindowEventMap[K]) => latest.current(event);
    window.addEventListener(type, listen);
    return () => window.removeEventListener(type, listen);
  }, [type]);
}
