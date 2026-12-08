// SVG 入口：协调器、hooks、store 和 3D 入口是同一份，只换宿主。这里不引 three，3D 入口也不引 gsap。
export { h, jsx, Fragment, isElement, tags } from '../element.js';
export { Suspense, ErrorBoundary, createPortal, flush } from '../reconciler.js';
export {
  useState, useReducer, useRef, useMemo, useCallback, useEffect, useLayoutEffect,
  createContext, useContext, memo, suspend,
} from '../hooks.js';
export { createStore } from '../store.js';
export { createRoot } from './root.js';
export { useGsap } from './gsap.js';
