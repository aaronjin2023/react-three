// <Canvas>：页面树（qi3d/dom）里的一块 3D 画面。它自己是一个 <div>，里面开一个 three 的渲染根，children 画在那里面。
import { h } from './element.ts';
import { useEffect, useRef } from './hooks.ts';
import { createRoot } from './root.ts';
import type { Root, RootOptions } from './elements.ts';
import type { QiElement, QiNode } from './types.ts';

export type CanvasProps = RootOptions & { class?: string; style?: string | Record<string, string | number | null | undefined>; children?: QiNode };

/**
 *   <Canvas class="stage" camera={{ position: [9, 8, 12], fov: 36 }}> <Scene /> </Canvas>
 * class、style 落在那个 <div> 上（大小由它定）。其余属性就是 createRoot 的选项，只在建的时候读一次；onPointerMissed 随时可以换。
 * 两棵树共用一个调度器和同一批 store；context 不跨过去，要跨的数据放 store。
 */
export function Canvas({ children, class: className, style, onPointerMissed, ...options }: CanvasProps): QiElement {
  const el = useRef<HTMLElement>(), root = useRef<Root>(), missed = useRef<RootOptions['onPointerMissed']>();
  missed.current = onPointerMissed;
  useEffect(() => {
    root.current = createRoot(el.current!, { ...options, onPointerMissed: (e) => missed.current?.(e) });
    return () => root.current!.unmount();
  }, []);
  useEffect(() => void root.current!.render(children));
  return h('div', { ref: el, class: className, style });
}
