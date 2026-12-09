// SVG 和页面两个宿主的渲染根是同一个：没有渲染器、相机和帧循环，只把元素树落成 container 里的节点
import { createTree } from './reconciler.ts';
import type { Host, QiNode } from './types.ts';

export interface Root {
  render(element: QiNode): Root;
  unmount(): void;
}

export function pageRoot(entry: string, createHost: (doc: Document) => Host, container: Element): Root {
  if (!container?.ownerDocument) throw new Error(`${entry}: createRoot 需要一个页面元素`);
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
