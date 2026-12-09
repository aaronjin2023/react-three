// DOM 入口：页面上的按钮、面板也用组件写。协调器、hooks、store 和另外两个入口是同一份，这里不引 three。
import { createPortal as portal } from '../reconciler.ts';
import type { QiElement, QiNode } from '../types.ts';

export { h, jsx, Fragment, isElement, tags } from '../element.ts';
export { Suspense, ErrorBoundary, flush } from '../reconciler.ts';
export {
  useState, useReducer, useRef, useMemo, useCallback, useEffect, useLayoutEffect,
  createContext, useContext, memo, suspend,
} from '../hooks.ts';
export { createStore } from '../store.ts';
export { createRoot } from './root.ts';

/** 把子树渲染进页面上另一个节点 */
export const createPortal = portal as (children: QiNode, container: Element) => QiElement;

export type { Component, ElementType, Key, QiElement, QiNode, Ref, RefProp } from '../types.ts';
export type { Context, SetState } from '../hooks.ts';
export type { Store } from '../store.ts';
export type { Root } from './root.ts';
export type { DomElements, DomHandlers, DomProps } from './elements.ts';
