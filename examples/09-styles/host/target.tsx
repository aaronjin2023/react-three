// 场景里能点的东西：一个真的 <button>，跟着它在场景里的位置走，键盘和读屏都能用。
import { useEffect, useMemo, useRef } from 'qi3d';
import { Html } from 'qi3d/kit';
import { H, W, useGame } from './game.ts';

type HtmlProps = Parameters<typeof Html>[0];

/** 给元素（或 document）挂一个事件。处理函数每次渲染都换成最新的，不用重挂 */
export function useEvent<K extends keyof HTMLElementEventMap>(element: EventTarget, type: K, handler: (event: HTMLElementEventMap[K]) => void) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    const listen = (event: Event) => latest.current(event as HTMLElementEventMap[K]);
    element.addEventListener(type, listen);
    return () => element.removeEventListener(type, listen);
  }, [element, type]);
}

/**
 * 点按目标。name 是它的名字（读屏念的、默认也显示出来的）；text 为 false 时不显示，只留给读屏。
 * width、height 是 960×560 画面上的像素（最小 44px）；next 给它加一圈"轮到这个"的提示；
 * autoFocus 是一出现就把键盘焦点接过去（焦点正落在别处的话不抢）。其余属性（position…）落在它跟着走的那个点上。这一局结束后不再响应。
 * 按钮在页面里的先后（也就是 Tab 键的顺序）是它们出现的先后，所以别把它直接放在自己要挂起等素材的组件里。
 */
export type TargetProps = {
  name: string;
  onPress?: () => void;
  width?: number;
  height?: number;
  text?: boolean;
  disabled?: boolean;
  next?: boolean;
  autoFocus?: boolean;
} & Omit<HtmlProps, 'name' | 'text' | 'element' | 'interactive'>;

export function Target({ name, onPress, width, height, text = true, disabled = false, next = false, autoFocus = false, ...props }: TargetProps) {
  const playing = useGame((game) => game.status === 'playing');
  const button = useMemo(() => Object.assign(document.createElement('button'), { type: 'button', className: 'target' }), []);
  useEvent(button, 'click', () => { if (playing) onPress?.(); });
  useEffect(() => {
    button.setAttribute('aria-label', name);
    button.replaceChildren(...(text ? [Object.assign(document.createElement('span'), { textContent: name })] : []));
  }, [button, name, text]);
  useEffect(() => {
    button.disabled = disabled;
    button.toggleAttribute('data-next', next);
  }, [button, disabled, next]);
  useEffect(() => {
    button.style.width = width ? `max(44px, calc(var(--stage-w) * ${width / W}))` : '';
    button.style.height = height ? `max(44px, calc(var(--stage-h) * ${height / H}))` : '';
  }, [button, width, height]);
  useEffect(() => {
    if (autoFocus && document.activeElement === document.body) button.focus({ preventScroll: true });
  }, [button]);
  return <Html element={button} interactive {...props} />;
}
