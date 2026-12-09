import type { Object3D } from 'three';
import { createPortal as portal } from './reconciler.ts';
import type { QiElement, QiNode } from './types.ts';

export * from './common.ts';
export { extend } from './host.ts';
export { useThree, useFrame, useLoader } from './three-hooks.ts';
export { createRoot } from './root.ts';
export { Canvas } from './canvas.ts';

/** 把子树渲染进别的容器：另一个场景，或某个已有的 Object3D */
export const createPortal = portal as (children: QiNode, container: Object3D) => QiElement;

export type { CanvasProps } from './canvas.ts';
export type {
  EventHandlers, NodeProps, PointerEvent3D, PrimitiveProps, Root, RootOptions, RootState, ThreeElements,
} from './elements.ts';
