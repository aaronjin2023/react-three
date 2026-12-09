// SVG 的现成组件：动效都建在 GSAP 上，gsap 只在这个目录里引用。
export { Motion, Draw, useMotion } from './motion.ts';
export type { Pose, Transition } from './motion.ts';
export { useHover } from './input.ts';
export { useGsap } from './gsap.ts';
