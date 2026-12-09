import type { ThreeElements } from './elements.ts';
import type { ElementType as QiElementType, Key, QiElement, QiNode } from './types.ts';

export { jsx, jsx as jsxs, jsx as jsxDEV, Fragment } from './element.ts';

export declare namespace JSX {
  type Element = QiElement;
  type ElementType = QiElementType;
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicAttributes { key?: Key }
  // 没列出的标签（extend 注册的自定义类）也放行
  type IntrinsicElements = ThreeElements & { [tag: string]: any };
}
export type { QiNode };
