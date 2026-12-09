// DOM 渲染根：把元素树落成 container 里的页面节点。3D 画面用 qi3d 的 <Canvas> 放进这棵树。
import { pageRoot } from '../page-root.ts';
import { createHost } from './host.ts';

export type { Root } from '../page-root.ts';

/** createRoot(document.getElementById('app')).render(<App />) */
export const createRoot = (container: Element) => pageRoot('qi3d/dom', createHost, container);
