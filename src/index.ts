import type { Object3D } from 'three';
import { createPortal as portal } from './reconciler.ts';
import type { QiElement, QiNode } from './types.ts';

export { h, jsx, Fragment, isElement, tags } from './element.ts';
export { extend } from './host.ts';
export { Suspense, ErrorBoundary, flush } from './reconciler.ts';
export {
  useState, useReducer, useRef, useMemo, useCallback, useEffect, useLayoutEffect,
  createContext, useContext, memo, suspend,
} from './hooks.ts';
export { useThree, useFrame, useLoader } from './three-hooks.ts';
export { createStore } from './store.ts';
export { createRoot } from './root.ts';
export { Canvas } from './canvas.ts';

/** 把子树渲染进别的容器：另一个场景，或某个已有的 Object3D */
export const createPortal = portal as (children: QiNode, container: Object3D) => QiElement;

export type { Component, ElementType, Key, QiElement, QiNode, Ref, RefProp } from './types.ts';
export type { Context, SetState } from './hooks.ts';
export type { Store } from './store.ts';
export type { CanvasProps } from './canvas.ts';
export type {
  EventHandlers, NodeProps, PointerEvent3D, PrimitiveProps, Root, RootOptions, RootState, ThreeElements,
} from './elements.ts';
