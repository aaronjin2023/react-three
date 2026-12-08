import type { ElementType as QiElementType, Key, QiElement, QiNode } from './core';
import type { SvgElements } from './svg';

export { Fragment, jsx, jsx as jsxs, jsx as jsxDEV } from './core';

export namespace JSX {
  type Element = QiElement;
  type ElementType = QiElementType;
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicAttributes { key?: Key }
  type IntrinsicElements = SvgElements;
}
export type { QiNode };
