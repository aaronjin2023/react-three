import type { ElementType as QiElementType, Key, QiElement, QiNode } from '../types.ts';
import type { DomElements } from './elements.ts';

export { jsx, jsx as jsxs, jsx as jsxDEV, Fragment } from '../element.ts';

export declare namespace JSX {
  type Element = QiElement;
  type ElementType = QiElementType;
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicAttributes { key?: Key }
  type IntrinsicElements = DomElements;
}
export type { QiNode };
