// qi3d/svg 的类型：共用的部分在 core.d.ts，这里只有 SVG 宿主自己的。
import type { Key, QiElement, QiNode, RefProp } from './core';

export * from './core';

// ---------- 宿主元素的属性 ----------
type Handler<E extends Event, T> = (event: E & { currentTarget: T }) => void;

/** 常用事件带类型。其余 on 开头的属性同样会接成监听（onAnimationEnd → animationend），只是不带类型 */
export interface SvgHandlers<T> {
  onClick?: Handler<MouseEvent, T>;
  onDoubleClick?: Handler<MouseEvent, T>;
  onContextMenu?: Handler<MouseEvent, T>;
  onWheel?: Handler<WheelEvent, T>;
  onPointerDown?: Handler<PointerEvent, T>;
  onPointerUp?: Handler<PointerEvent, T>;
  onPointerMove?: Handler<PointerEvent, T>;
  onPointerOver?: Handler<PointerEvent, T>;
  onPointerOut?: Handler<PointerEvent, T>;
  onPointerEnter?: Handler<PointerEvent, T>;
  onPointerLeave?: Handler<PointerEvent, T>;
  onPointerCancel?: Handler<PointerEvent, T>;
  onKeyDown?: Handler<KeyboardEvent, T>;
  onKeyUp?: Handler<KeyboardEvent, T>;
  onFocus?: Handler<FocusEvent, T>;
  onBlur?: Handler<FocusEvent, T>;
}

export interface SvgProps<T extends SVGElement = SVGElement> extends SvgHandlers<T> {
  ref?: RefProp<T>;
  key?: Key;
  /** 全是字符串、数字时就是元素的文字内容 */
  children?: QiNode;
  /** 写对象时只动声明的那几项（动效写的内联样式不受影响）；写字符串是整个替换 */
  style?: string | Record<string, string | number | null | undefined>;
  /** 其余属性原样写到元素上：stroke-width、viewBox、aria-label…… 数组用逗号连起来，null / false 是去掉 */
  [attribute: string]: any;
}

/** 标签就是 SVG 的标签：<svg>、<g>、<path>、<circle>、<text>、<linearGradient>…… */
export type SvgElements = { [K in keyof SVGElementTagNameMap]: SvgProps<SVGElementTagNameMap[K]> };

// ---------- 内建组件 ----------
/** 把子树渲染进页面上另一个节点 */
export function createPortal(children: QiNode, container: Element): QiElement;

// ---------- 渲染根 ----------
export interface Root {
  render(element: QiNode): Root;
  unmount(): void;
}
/** container：页面上任意元素；也可以是现成的 <svg> 或 <g>，那样就直接往里面画 */
export function createRoot(container: Element): Root;
