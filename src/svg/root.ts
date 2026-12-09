// SVG 渲染根：没有渲染器、相机和帧循环，画是浏览器的事。这里只把元素树落成 container 里的 SVG 节点。
import { createTree } from '../reconciler.ts';
import type { QiNode } from '../types.ts';
import { createHost } from './host.ts';

export interface Root {
  render(element: QiNode): Root;
  unmount(): void;
}

/**
 * createRoot(container).render(<svg viewBox="0 0 800 600">…</svg>)
 * container：页面上任意元素；也可以是现成的 <svg> 或 <g>，那样就直接往里面画。
 */
export function createRoot(container: Element): Root {
  if (!container?.ownerDocument) throw new Error('qi3d/svg: createRoot 需要一个页面元素');
  const tree = createTree({ host: createHost(container.ownerDocument), invalidate() {} }, container);
  return {
    render(element) {
      tree.render(element);
      return this;
    },
    unmount() {
      tree.unmount();
    },
  };
}
