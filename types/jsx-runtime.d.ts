import type { ElementType as QiElementType, Key, QiElement, QiNode, ThreeElements } from './index';

export { Fragment, jsx, jsx as jsxs, jsx as jsxDEV } from './index';

export namespace JSX {
  type Element = QiElement;
  type ElementType = QiElementType;
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicAttributes { key?: Key }
  // 没列出的标签（extend 注册的自定义类）也放行
  type IntrinsicElements = ThreeElements & { [tag: string]: any };
}
export type { QiNode };
