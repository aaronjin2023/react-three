/// <reference types="gsap" />
// qi3d/svg/kit 的类型：建在 GSAP 上的动效组件和小工具。gsap 只有这个入口要用。
import type { Component, Ref, SvgHandlers, SvgProps } from './svg';

/** 怎么补过去 */
export interface Transition {
  /** 秒，默认 0.5。系统设了"减少动态效果"时不补，直接到位 */
  duration?: number;
  /** GSAP 的缓动名：'power2.out'（默认）、'back.out(2)'、'elastic.out(1, 0.4)'…… */
  ease?: string;
  /** 秒，默认 0 */
  delay?: number;
}

/** 一个 <g> 摆成什么样 */
export interface Pose {
  x?: number; y?: number;
  /** 度 */
  rotation?: number;
  scale?: number; opacity?: number;
}

/**
 * 声明目标，过程自动补：<Motion x={open ? 120 : 0} scale={hot ? 1.1 : 1}>。它是一个 <g>，其余属性原样给这个 <g>。
 * 几样属性要不同的节奏，就一层套一层。
 */
export const Motion: Component<SvgProps<SVGGElement> & Pose & Transition & {
  /** 入场前的起点；不给就一出场直接在目标上 */
  initial?: Pose;
  /** 位置归 Motion 管，不要再写 transform */
  transform?: never;
}>;

/** 描线：progress 0 是没画，1 是画完，变了就补过去。其余属性原样给 tag 那个图形 */
export const Draw: Component<SvgProps<SVGGeometryElement> & Transition & {
  /** 默认 'path' */
  tag?: 'path' | 'circle' | 'ellipse' | 'rect' | 'line' | 'polyline' | 'polygon';
  /** 0..1，默认 1 */
  progress?: number;
  /** 入场前画到哪；initial={0} 就是一出场画一遍 */
  initial?: number;
}>;

/**
 * Motion、Draw 底下的 hook：让 ref 指的元素跟着 target 走。target 里是 GSAP 认识的属性（x、scale、attr: { r: 30 }……），
 * 它的值一变就从当前的样子补过去。交给它动的属性，JSX 里不要再写。
 */
export function useMotion(ref: Ref<Element | null | undefined>, target: gsap.TweenVars, options?: Transition & { initial?: gsap.TweenVars }): void;

/** const [hovered, bind] = useHover(); <g {...bind} /> */
export function useHover(): [boolean, Required<Pick<SvgHandlers<SVGElement>, 'onPointerEnter' | 'onPointerLeave'>>];

/**
 * 上面这些不够用时直接写 GSAP：挂载后（ref 已就位）跑 setup；deps 每变一次再跑一次，之前的补间不撤销，好让新的从当前位置接着走。
 * setup 建的补间和时间线、它返回的清理函数，都在组件卸载时一起撤销。
 */
export function useGsap(setup: (context: gsap.Context) => void | (() => void), deps?: readonly unknown[]): void;
