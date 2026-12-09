// SVG 入口：协调器、hooks、store 和 3D 入口是同一份，只换宿主。这里不引 three，也不引 gsap（动效在 ./kit 里）。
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
export type { SvgElements, SvgHandlers, SvgProps } from './elements.ts';
