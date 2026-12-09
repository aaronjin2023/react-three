// SVG 渲染根：画是浏览器的事，这里只把元素树落成 container 里的 SVG 节点。
import { pageRoot } from '../page-root.ts';
import { createHost } from './host.ts';

export type { Root } from '../page-root.ts';

/**
 * createRoot(container).render(<svg viewBox="0 0 800 600">…</svg>)
 * container：页面上任意元素；也可以是现成的 <svg> 或 <g>，那样就直接往里面画。
 */
export const createRoot = (container: Element) => pageRoot('qi3d/svg', createHost, container);
