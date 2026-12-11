// 黏土的零件和定格。<Ball> <Slab> <Roll> 是三种捏法；<StopMotion> 让里面的东西一格一格动。
import type * as THREE from 'three';
import { h } from '../element.ts';
import type { ThreeElements } from '../elements.ts';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from '../hooks.ts';
import { rng } from '../paper/print.ts';
import { useFrame } from '../three-hooks.ts';
import type { QiElement, QiNode } from '../types.ts';
import { ballGeometry, rollGeometry, slabGeometry } from './geometry.ts';
import type { Vec3 } from './geometry.ts';
import { SHIFT, clayMaterial } from './material.ts';

export interface Stop {
  /** 第几格 */
  frame: number;
  /** 这一格是第几秒。照它算姿势，动作就是一格一格的 */
  time: number;
  /** 每一格手痕变不变 */
  boil: boolean;
}
const StopContext = createContext<Stop>({ frame: 0, time: 0, boil: false });

/** 现在是第几格、第几秒。不在 <StopMotion> 里就一直是第 0 格 */
export const useStop = (): Stop => useContext(StopContext);

/**
 * 定格：里面的东西按 fps 一格一格动（12 是"一拍二"，最像手捏动画；24 是"一拍一"；60 就顺了）。
 * boil：每一格都是手重新摆过的，指纹换一遍，位置和大小差一点点。
 */
export function StopMotion({ fps = 12, boil = true, paused = false, children }: { fps?: number; boil?: boolean; paused?: boolean; children?: QiNode }): QiElement {
  const [frame, setFrame] = useState(0);
  const clock = useRef({ t: 0, frame: 0 }).current;
  useFrame((_, dt) => {
    if (paused) return;
    clock.t += dt;
    const now = Math.floor(clock.t * fps);
    if (now === clock.frame) return;
    clock.frame = now;
    if (boil) { const random = rng(now + 1); SHIFT.value.set(random(), random(), random()); }
    setFrame(now);
  });
  const value = useMemo(() => ({ frame, time: frame / fps, boil }), [frame, fps, boil]);
  return h(StopContext.Provider, { value }, children);
}

/**
 * 捏一下：压扁了再弹回来，体积不变，一格一格地弹。要在 <StopMotion> 里。
 *   const [squash, poke] = usePoke();
 *   <group scale={squash} onClick={poke}>…</group>
 */
export function usePoke(depth = 0.3): [scale: Vec3, poke: (event?: { stopPropagation?(): void }) => void] {
  const { time } = useStop(), now = useRef(time);
  now.current = time;
  const [at, setAt] = useState(-Infinity);
  const poke = useCallback((event?: { stopPropagation?(): void }) => {
    event?.stopPropagation?.(); // 捏的是最前面那一个，后面的不跟着扁
    setAt(now.current);
  }, []);
  const since = time - at, y = since > 1.5 ? 1 : 1 - depth * Math.exp(-4.5 * since) * Math.cos(15 * since), wide = 1 / Math.sqrt(y);
  return [[wide, y, wide], poke];
}

export type ClayProps = Omit<ThreeElements['group'], 'children'> & {
  color?: THREE.ColorRepresentation;
  /** 同一个数捏出来的一模一样，换一个数就是另一块 */
  seed?: number;
  /** 揉得多不平：0 是光溜溜的，1 是手捏的样子（默认） */
  lumps?: number;
};

const STILL = { scale: [1, 1, 1] as Vec3, rotation: [0, 0, 0] as Vec3 };

function Piece({ geometry, color = '#d8cfc0', seed = 1, lumps: _, ...props }: ClayProps & { geometry: THREE.BufferGeometry }): QiElement {
  const { frame, boil } = useStop();
  useEffect(() => () => geometry.dispose(), [geometry]);
  let pose = STILL;
  if (boil) {
    const random = rng(seed * 131 + frame), wobble = (size: number) => (random() - 0.5) * size;
    pose = { scale: [1 + wobble(0.014), 1 + wobble(0.014), 1 + wobble(0.014)], rotation: [wobble(0.012), wobble(0.012), wobble(0.012)] };
  }
  return h('group', props, h('mesh', { geometry, material: clayMaterial(color), castShadow: true, receiveShadow: true, ...pose }));
}

/** 揉出来的一团。size：直径，或者三个方向各自的直径 */
export function Ball({ size = 1, ...props }: ClayProps & { size?: number | Vec3 }): QiElement {
  const geometry = useMemo(() => ballGeometry(size, props.seed, props.lumps), [String(size), props.seed, props.lumps]);
  return h(Piece, { geometry, ...props });
}

/** 压出来的一块板。size：宽、厚、深；round：边倒多圆；corner：从上往下看有多方（2 椭圆，默认 5 圆角矩形） */
export function Slab({ size, round, corner, ...props }: ClayProps & { size: Vec3; round?: number; corner?: number }): QiElement {
  const geometry = useMemo(() => slabGeometry(size, props.seed, props.lumps, round, corner), [String(size), props.seed, props.lumps, round, corner]);
  return h(Piece, { geometry, ...props });
}

/** 搓出来的一条。path：从一头到另一头经过的点；radius：粗细，给两个数就是一头粗一头细。path 每变一次就重搓一遍 */
export function Roll({ path, radius = 0.1, ...props }: ClayProps & { path: Vec3[]; radius?: number | [from: number, to: number] }): QiElement {
  const geometry = useMemo(() => rollGeometry(path, radius, props.seed, props.lumps), [String(path), String(radius), props.seed, props.lumps]);
  return h(Piece, { geometry, ...props });
}
