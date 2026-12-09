import type { ElementType as QiElementType, Key, QiElement, QiNode } from '../types.ts';
import type { SvgElements } from './elements.ts';

export { jsx, jsx as jsxs, jsx as jsxDEV, Fragment } from '../element.ts';

export declare namespace JSX {
  type Element = QiElement;
  type ElementType = QiElementType;
  interface ElementChildrenAttribute { children: {} }
  interface IntrinsicAttributes { key?: Key }
  type IntrinsicElements = SvgElements;
}
export type { QiNode };
