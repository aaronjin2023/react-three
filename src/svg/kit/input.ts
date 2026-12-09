// 输入小工具。
import { useMemo, useState } from '../../hooks.ts';
import type { SvgHandlers } from '../elements.ts';

type HoverBind = Required<Pick<SvgHandlers<SVGElement>, 'onPointerEnter' | 'onPointerLeave'>>;

/** const [hovered, bind] = useHover(); <g {...bind} /> */
export function useHover(): [boolean, HoverBind] {
  const [hovered, set] = useState(false);
  // enter / leave 不冒泡：指针在子节点之间挪动时不会一闪一闪
  const bind = useMemo<HoverBind>(() => ({ onPointerEnter: () => set(true), onPointerLeave: () => set(false) }), []);
  return [hovered, bind];
}
