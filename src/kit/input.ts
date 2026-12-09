// 输入小工具。
import { useEffect, useMemo, useState } from '../hooks.ts';
import { useThree } from '../three-hooks.ts';
import type { EventHandlers, PointerEvent3D } from '../elements.ts';

type HoverBind = Required<Pick<EventHandlers, 'onPointerOver' | 'onPointerOut'>>;

/** 当前按住的键（KeyboardEvent.code 的集合）。不触发重渲染，在 useFrame 里读：keys.has('KeyW') */
export function useKeyboard(): Set<string> {
  const keys = useMemo(() => new Set<string>(), []);
  useEffect(() => {
    const down = (e: KeyboardEvent) => keys.add(e.code);
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const clear = () => keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, []);
  return keys;
}

/** const [hovered, bind] = useHover(); <mesh {...bind} /> */
export function useHover(): [boolean, HoverBind] {
  const [hovered, set] = useState(false);
  const bind = useMemo<HoverBind>(() => ({
    onPointerOver: (e: PointerEvent3D) => { e.stopPropagation(); set(true); },
    onPointerOut: () => set(false),
  }), []);
  return [hovered, bind];
}

/** active 为真时把鼠标指针换成手型（或你给的样式） */
export function useCursor(active: boolean, cursor = 'pointer'): void {
  const canvas = useThree((s) => s.canvas);
  useEffect(() => {
    if (!active || typeof document === 'undefined') return;
    // 设在画布上：three 的相机控制会给画布写内联的 cursor，设在 body 上的会被它盖住
    const style = (canvas ?? document.body).style;
    const prev = style.cursor;
    style.cursor = cursor;
    return () => { style.cursor = prev; };
  }, [active, cursor, canvas]);
}
