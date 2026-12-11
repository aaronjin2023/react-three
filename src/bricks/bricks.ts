// 一堆拼插积木。数据是一个数组，一项一块；同一种形的块合成一次实例化绘制。
import * as THREE from 'three';
import { Fragment, h } from '../element.ts';
import { useEffect, useMemo, useRef, useState } from '../hooks.ts';
import { Instances } from '../kit/content.ts';
import type { InstanceItem } from '../kit/content.ts';
import { useFrame, useThree } from '../three-hooks.ts';
import type { QiElement } from '../types.ts';
import { PLATE, brickGeometry } from './geometry.ts';

export interface Brick {
  /** 占几颗凸点：[沿 x, 沿 z] */
  size: [x: number, z: number];
  /** 最靠 -x、-z 的那颗凸点在第几格；y 是第几层薄板（一块砖高 3 层，底板顶面是第 0 层） */
  at: [x: number, layer: number, z: number];
  color: THREE.ColorRepresentation;
  /** 'brick' 砖，高 3 层（默认）| 'plate' 薄板，高 1 层 | 'tile' 光面板，高 1 层、没有凸点 */
  kind?: 'brick' | 'plate' | 'tile';
}

export interface BricksProps {
  /** 顺序就是搭的顺序 */
  bricks: Brick[];
  /** 现在该有前几块；不给就是全部。变多：新的那些一块接一块落下来。变少：多出来的直接拿走 */
  built?: number;
  /** 相邻两块隔几秒落，默认 0.05 */
  interval?: number;
  /** 一块从出现到扣上用几秒，默认 0.26 */
  fall?: number;
  /** 从多高落下来，默认 5 */
  drop?: number;
  /** 一块扣上的那一刻（挂载时就在的那些不报） */
  onPlace?(brick: Brick): void;
}

// 亮面塑料：一层清漆管高光，底下的颜色逐块给
const PLASTIC = new THREE.MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.16, envMapIntensity: 1.3 });
const LAYERS = { brick: 3, plate: 1, tile: 1 };
const GONE: InstanceItem = { scale: 0 };

/**
 * <Bricks bricks={house} built={n} onPlace={(b) => clack(b.size[0] * b.size[1])} />
 * built 只说"现在该有几块"，中间的过程是积木自己的：先落的先到，越落越快，到位就停死。
 * bricks 要是稳定的引用（模块里的常量，或者 useMemo 出来的）。
 */
export function Bricks({ bricks, built = bricks.length, interval = 0.05, fall = 0.26, drop = 5, onPlace }: BricksProps): QiElement {
  const invalidate = useThree((s) => s.invalidate);
  const [, redraw] = useState(0);
  const want = Math.max(0, Math.min(Math.round(built), bricks.length));
  // 这个组件自己的钟（秒，只在有块在路上时走），和每一块开始落的时刻。挂载时就该在的直接摆好，不演
  const run = useRef<{ t: number; starts: number[]; placed: number } | null>(null);
  const clock = (run.current ??= { t: 0, starts: Array(want).fill(-Infinity), placed: want });

  const { shapes, rest } = useMemo(() => {
    const shapes = new Map<string, { geometry: THREE.BufferGeometry; members: number[] }>();
    const rest = bricks.map(({ size: [w, d], at: [x, layer, z], color, kind = 'brick' }, i): InstanceItem => {
      const key = `${kind} ${w}x${d}`;
      if (!shapes.has(key)) shapes.set(key, { geometry: brickGeometry(w, d, LAYERS[kind], kind !== 'tile'), members: [] });
      shapes.get(key)!.members.push(i);
      return { position: [x + (w - 1) / 2, layer * PLATE, z + (d - 1) / 2], color };
    });
    return { shapes: [...shapes], rest };
  }, [bricks]);

  useEffect(() => {
    const { starts } = clock;
    if (starts.length === want) return;
    if (starts.length > want) clock.placed = Math.min(clock.placed, (starts.length = want));
    while (starts.length < want) starts.push(Math.max(clock.t, (starts.at(-1) ?? -Infinity) + interval));
    redraw((n) => n + 1);
    invalidate();
  }, [want]);

  useFrame((_, dt) => {
    const { starts } = clock, end = (starts.at(-1) ?? -Infinity) + fall;
    if (clock.t > end && clock.placed >= starts.length) return; // 都落定了：钟停下，不重画，也不再要帧
    clock.t += dt;
    while (clock.placed < starts.length && starts[clock.placed] + fall <= clock.t) {
      const brick = bricks[clock.placed++]; // 计数不能写进 onPlace?.() 的括号里：没给 onPlace 时括号里的不执行，这里就出不去了
      onPlace?.(brick);
    }
    redraw((n) => n + 1);
    invalidate();
  });

  // 落定的块每次都给同一个对象，<Instances> 就只重写还在路上的那几块
  const pose = (i: number): InstanceItem => {
    if (i >= clock.starts.length) return GONE;
    const u = (clock.t - clock.starts[i]) / fall;
    if (u >= 1) return rest[i];
    if (u < 0) return GONE;
    const [x, y, z] = rest[i].position!;
    return { position: [x, y + drop * (1 - u * u), z], color: rest[i].color, scale: Math.min(1, 0.4 + u * 2.4) };
  };
  return h(Fragment, null, shapes.map(([key, { geometry, members }]) => h(Instances, { key, geometry, material: PLASTIC, items: members.map(pose) })));
}
