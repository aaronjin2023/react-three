// DOM 渲染根：把元素树落成 container 里的页面节点。3D 画面用 qi3d 的 <Canvas> 放进这棵树。
import { createTree } from '../reconciler.js';
import { createHost } from './host.js';

/** createRoot(document.getElementById('app')).render(<App />) */
export function createRoot(container) {
  if (!container?.ownerDocument) throw new Error('qi3d/dom: createRoot 需要一个页面元素');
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
