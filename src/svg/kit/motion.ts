// 动起来：声明目标，过程交给 GSAP 补。写法照 3D 那边 kit 的 Motion。
import { gsap } from 'gsap';
import { h } from '../../element.ts';
import { useRef } from '../../hooks.ts';
import type { QiElement, Ref } from '../../types.ts';
import type { SvgProps } from '../elements.ts';
import { useGsap } from './gsap.ts';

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

// 系统设了"减少动态效果"就不做过渡，直接到位
const still = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const defined = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null));

/**
 * 让 ref 指的元素跟着 target 走：useMotion(ref, { x: open ? 120 : 0 }, { duration: 0.4 })
 * target 里是 GSAP 认识的属性：x、y、rotation、scale、opacity、attr: { r: 30 }……
 * 挂载时直接摆到位（给了 initial 就先摆到 initial 再补过去）；之后 target 的值一变，就从当前的样子补过去。
 */
export function useMotion(
  ref: Ref<Element | null | undefined>,
  target: gsap.TweenVars,
  { duration = 0.5, ease = 'power2.out', delay = 0, initial }: Transition & { initial?: gsap.TweenVars } = {},
): void {
  const mounted = useRef(false);
  useGsap(() => {
    const el = ref.current!, calm = still();
    if (!mounted.current) {
      mounted.current = true;
      gsap.set(el, { ...target, ...initial });
      if (!initial) return;
    }
    gsap.to(el, { ...target, duration: calm ? 0 : duration, delay: calm ? 0 : delay, ease, overwrite: 'auto' });
  }, [JSON.stringify(target)]);
}

/**
 * 声明目标，过程自动补：<Motion x={open ? 120 : 0} scale={hot ? 1.1 : 1}>
 * 它是一个 <g>：x / y / rotation（度）/ scale / opacity 一变，就从当前的样子补过去；duration、ease、delay 说怎么补。
 * initial={{ scale: 0 }} 指定入场前的起点。几样属性要不同的节奏，就一层套一层。
 */
export type MotionProps = SvgProps<SVGGElement> & Pose & Transition & {
  /** 入场前的起点；不给就一出场直接在目标上 */
  initial?: Pose;
  /** 位置归 Motion 管，不要再写 transform */
  transform?: never;
};
export function Motion({ x, y, rotation, scale, opacity, duration, ease, delay, initial, children, ...props }: MotionProps): QiElement {
  const ref = useRef<SVGGElement>();
  // GSAP 默认绕内容外框的左上角转和缩。趁还没有任何变换，把支点定在这个 <g> 自己的原点，和手写 transform 一致；
  // 只能定这一次：svgOrigin 是按元素当时所在的位置换算的，挪过以后再设就偏了
  useGsap(() => void gsap.set(ref.current!, { svgOrigin: '0 0' }));
  useMotion(ref, defined({ x, y, rotation, scale, opacity }), { duration, ease, delay, initial });
  return h('g', { ...props, ref }, children);
}

const dash = (progress: number) => ({ attr: { 'stroke-dashoffset': 1 - progress } });

/**
 * 描线：progress 0 是没画，1 是画完，变了就补过去。<Draw tag="circle" r={40} progress={done ? 1 : 0} />
 * tag 是能描边的图形（path、circle、rect、line、polyline……），其余属性原样给它。initial={0} 让它一出场就画一遍。
 */
export type DrawProps = SvgProps<SVGGeometryElement> & Transition & {
  /** 默认 'path' */
  tag?: 'path' | 'circle' | 'ellipse' | 'rect' | 'line' | 'polyline' | 'polygon';
  /** 0..1，默认 1 */
  progress?: number;
  /** 入场前画到哪；initial={0} 就是一出场画一遍 */
  initial?: number;
};
export function Draw({ tag = 'path', progress = 1, duration, ease, delay, initial, ...props }: DrawProps): QiElement {
  const ref = useRef<SVGGeometryElement>();
  useMotion(ref, dash(progress), { duration, ease, delay, initial: initial == null ? undefined : dash(initial) });
  // pathLength=1：不管图形实际多长，虚线都按 0..1 算，不用量长度
  return h(tag, { ...props, ref, pathLength: 1, 'stroke-dasharray': 1 });
}
