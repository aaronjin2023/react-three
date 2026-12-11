// 花园里的东西。每样只认属性；被捏的那一下、现在摆到第几格，都是它自己从定格里读的。
import { Ball, Roll, Slab, usePoke, useStop } from 'qi3d/clay';
import type { Vec3 } from 'qi3d/clay';
import { APPLE, APPLES, BARK, BOARD, BOARD_SIZE, CREAM, CROWN, DOTS, INK, LEAF, LEAF_LIGHT, SNAIL, SUN, swirl } from './data.ts';

type Placed = { at: Vec3; turn?: number; seed?: number };

/** 垫在最底下的那块板 */
export function Board() {
  return <Slab size={BOARD_SIZE} position={[0, -BOARD_SIZE[1] / 2, 0]} color={BOARD} seed={2} />;
}

const SWIRLS = ([1, -1] as const).map((side) => ({ side, path: swirl(side) }));

/** 蜗牛：身子一伸一缩，眼柄来回摆，隔一会儿眨一下眼 */
export function Snail({ at, turn = 0 }: Placed) {
  const { time } = useStop();
  const [squash, poke] = usePoke(0.25);
  const crawl = Math.sin(time * 2.4), sway = Math.sin(time * 1.7) * 0.13, blink = time % 3.4 < 0.17;
  return (
    <group position={at} rotation-y={turn}>
      <group scale={squash} onClick={poke}>
        <group scale={[1 + crawl * 0.035, 1 - crawl * 0.03, 1]}>
          <Roll path={[[-1.75, 0.14, 0], [-0.7, 0.27, 0], [0.5, 0.3, 0], [1.15, 0.5, 0], [1.4, 1.0, 0]]} radius={[0.13, 0.36]} color={SNAIL.body} seed={3} />
        </group>
        <Ball size={[0.86, 0.76, 0.8]} position={[1.47, 1.18, 0]} color={SNAIL.body} seed={4} />
        <group position={[-0.3, 1.22, 0]} rotation-z={crawl * 0.02}>
          <Ball size={[1.8, 1.8, 0.95]} color={SNAIL.shell} seed={5} />
          {SWIRLS.map(({ side, path }) => <Roll key={side} path={path} radius={0.075} color={SNAIL.swirl} seed={6 + side} />)}
        </group>
        {[-1, 1].map((side) => (
          <group key={side}>
            <Roll path={[[1.42, 1.45, side * 0.2], [1.5 + sway * 0.4, 1.8, side * 0.26], [1.58 + sway, 2.12, side * 0.3]]} radius={[0.075, 0.055]} color={SNAIL.body} seed={10 + side} />
            <group position={[1.58 + sway, 2.18, side * 0.3]}>
              <Ball size={0.36} color={CREAM} seed={12 + side} lumps={0.4} />
              <Ball size={blink ? [0.17, 0.035, 0.17] : 0.16} position={[0.14, 0.02, 0]} color={INK} seed={14 + side} />
            </group>
            <Ball size={[0.07, 0.19, 0.2]} position={[1.8, 1.08, side * 0.31]} color={SNAIL.cheek} seed={16 + side} />
          </group>
        ))}
        <Roll path={[[1.86, 1.12, -0.13], [1.91, 1.04, 0], [1.86, 1.12, 0.13]]} radius={0.028} color={INK} seed={18} />
      </group>
    </group>
  );
}

/** 蘑菇：一根柄、一顶伞、几个白点 */
export function Mushroom({ at, turn = 0, seed = 1, size = 1, color }: Placed & { size?: number; color: string }) {
  const [squash, poke] = usePoke(0.32);
  return (
    <group position={at} rotation-y={turn} scale={size}>
      <group scale={squash} onClick={poke}>
        <Roll path={[[0, 0, 0], [0.04, 0.98, 0]]} radius={[0.3, 0.22]} color={CREAM} seed={seed} />
        <Ball size={[1.5, 0.95, 1.5]} position={[0.04, 1.02, 0]} color={color} seed={seed + 1} />
        {DOTS.map(([around, up], i) => (
          <Ball key={i} size={0.22 + (i % 3) * 0.04} lumps={0.5} color={CREAM} seed={seed + 2 + i}
            position={[0.04 + 0.74 * Math.cos(up) * Math.cos(around), 1.02 + 0.46 * Math.sin(up), 0.74 * Math.cos(up) * Math.sin(around)]} />
        ))}
      </group>
    </group>
  );
}

/** 树：弯一点的树干，几团叶子攒成的树冠，挂几个果子 */
export function Tree({ at, turn = 0, seed = 1 }: Placed) {
  const { time } = useStop();
  const [squash, poke] = usePoke(0.14);
  return (
    <group position={at} rotation-y={turn}>
      <group scale={squash} onClick={poke}>
        <Roll path={[[0, -0.1, 0], [0.1, 1.2, 0.04], [-0.06, 2.4, 0]]} radius={[0.42, 0.27]} color={BARK} seed={seed} />
        <group rotation-z={Math.sin(time * 0.9) * 0.02}>
          {CROWN.map((lump, i) => <Ball key={i} size={lump.size} position={lump.at} color={i % 2 ? LEAF_LIGHT : LEAF} seed={seed + 1 + i} />)}
          {APPLES.map((apple, i) => <Ball key={i} size={0.34} position={apple} color={APPLE} seed={seed + 10 + i} lumps={0.5} />)}
        </group>
      </group>
    </group>
  );
}

const PETALS = [0, 1, 2, 3, 4, 5].map((i) => (i / 6) * Math.PI * 2);

/** 花：细茎在风里晃，花盘朝着 +x 抬起来 */
export function Flower({ at, turn = 0, seed = 1, color, height = 1.1 }: Placed & { color: string; height?: number }) {
  const { time } = useStop();
  const [squash, poke] = usePoke(0.25);
  const lean = Math.sin(time * 1.3 + seed) * 0.07, top: Vec3 = [0.2 + lean, height, 0];
  return (
    <group position={at} rotation-y={turn}>
      <group scale={squash} onClick={poke}>
        <Roll path={[[0, -0.05, 0], [0.03 + lean * 0.3, height * 0.55, 0], top]} radius={[0.075, 0.05]} color={LEAF} seed={seed} />
        <Ball size={[0.46, 0.09, 0.22]} position={[0.22, height * 0.34, 0]} rotation-z={0.55} color={LEAF_LIGHT} seed={seed + 1} />
        <group position={top} rotation-z={-0.85}>
          {PETALS.map((a, i) => <Ball key={i} size={[0.36, 0.13, 0.25]} position={[Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27]} rotation-y={-a} color={color} seed={seed + 2 + i} />)}
          <Ball size={[0.3, 0.22, 0.3]} position={[0, 0.04, 0]} color={SUN} seed={seed + 9} lumps={0.5} />
        </group>
      </group>
    </group>
  );
}

/** 石子：压扁的一团，一半陷在板里 */
export function Pebble({ at, turn = 0, seed = 1, size, color }: Placed & { size: Vec3; color: string }) {
  const [squash, poke] = usePoke(0.2);
  return <Ball size={size} position={[at[0], size[1] * 0.42, at[2]]} rotation-y={turn} scale={squash} onClick={poke} color={color} seed={seed} />;
}

const BLADES: Vec3[] = [[0.34, 0.62, 0.05], [-0.26, 0.5, 0.2], [0.02, 0.72, -0.24]];

/** 一丛草：三根一头尖的小条，各往一边倒 */
export function Grass({ at, seed = 1 }: Placed) {
  return (
    <group position={at} rotation-y={seed * 1.9}>
      {BLADES.map(([x, y, z], i) => <Roll key={i} path={[[x * 0.2, -0.05, z * 0.2], [x * 0.45, y * 0.6, z * 0.45], [x, y, z]]} radius={[0.085, 0.02]} color={i % 2 ? LEAF_LIGHT : LEAF} seed={seed * 3 + i} />)}
    </group>
  );
}
