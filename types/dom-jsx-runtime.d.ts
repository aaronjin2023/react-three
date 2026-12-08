import type { ElementType as QiElementType, Key, QiElement, QiNode } from './core';
import type { DomElements } from './dom';

export { Fragment, jsx, jsx as jsxs, jsx as jsxDEV } from './core';

export namespace JSX {
  type Element = QiElement;
  type ElementType = QiElementType;
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicAttributes { key?: Key }
  type IntrinsicElements = DomElements;
}
export type { QiNode };
