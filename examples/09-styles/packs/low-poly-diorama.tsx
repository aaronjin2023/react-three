// 低多边形微缩 ·「苹果满车」：一块果园小台面，点三棵树上的苹果，它们跳进推车。
// 复刻自 Game-Anything 风格包 low-poly-diorama 的示例场景（MIT）；模型是 Kenney 的 CC0 素材。
import type { Group } from 'three';
import { useRef, useState } from 'qi3d';
import { Block, Disc, Piece, Surface, Target, World, lerp, smooth, useNow, useRound, useStill, useTick } from '../host/index.ts';
import type { Pack, PieceProps } from '../host/index.ts';

const A = './assets/low-poly-diorama/';
const ORCHARD: [x: number, z: number][] = [[-3.4, 1.0], [-0.2, -1.2], [3.1, 0.45]]; // 三棵果树的 x、z
const FRUIT = ['#b94432', '#d98935', '#b13744'];
const NAMES = ['红苹果', '金苹果', '深红苹果'];
const GROUND = 0.202; // 草皮的上表面
const FLIGHT = 0.47, GAP = 0.52; // 一把苹果飞进车的秒数；隔这么久才接下一把

// ---------- 玩法 ----------

/** 采摘：记下每棵树是第几秒摘的。上一把还在飞的时候不接下一把 */
function useHarvest() {
  const [pickedAt, setPickedAt] = useState<Record<number, number>>({}); // 树的序号 → 摘下的时刻
  const { progress } = useRound();
  const now = useNow(), still = useStill();
  const pick = (i: number) => {
    const t = now(), last = Math.max(...Object.values(pickedAt));
    if (!still && t - last < GAP) return;
    const next = { ...pickedAt, [i]: t };
    setPickedAt(next);
    progress(Object.keys(next).length);
  };
  return { pickedAt, pick };
}

// ---------- 部件 ----------

/** 立在草皮上的一件模型 */
const Planted = ({ at: [x, z], turn = 0, ...props }: { at: [x: number, z: number]; turn?: number } & PieceProps) => <Piece position={[x, GROUND, z]} rotation-y={turn} {...props} />;

/** 垫高的小台面：土、草皮、一条土路 */
const Plot = () => (
  <>
    <Block color="#9eb3a2" at={[0, -0.95, 0]} size={[70, 0.13, 50]} flat />
    <Block color="#756451" at={[0, -0.38, 0]} size={[11, 0.92, 7.8]} />
    <Block color="#80995e" at={[0, 0.09, 0]} size={[11.03, 0.17, 7.83]} />
    <Block color="#ae865f" at={[0, 0.183, 2.35]} size={[10.67, 0.025, 1.47]} />
    <Block color="#c59f70" at={[0, 0.197, 2.35]} size={[10.67, 0.018, 1.02]} flat />
  </>
);

/** 果园四周：后面和左边的树篱、几棵野树、路两头的灯、等着装苹果的推车 */
const Surroundings = () => (
  <>
    {[0, 1, 2, 3, 4].map((i) => <Planted key={`back${i}`} src={A + 'hedge.glb'} size={2.05} at={[-4.23 + i * 2.12, -3.4]} />)}
    {[0, 1, 2, 3, 4].map((i) => <Planted key={`side${i}`} src={A + 'hedge.glb'} size={2.05} at={[-5.04, -2.65 + i * 0.64]} turn={Math.PI / 2} scale={0.56} />)}
    {[[-4.2, -2, 0.75], [3.93, -2.27, 0.8], [5.0, -0.65, 0.69], [-2.7, -2.58, 0.51]].map(([x, z, s], i) => (
      <Planted key={`wild${i}`} src={A + 'tree-crooked.glb'} size={2.75} at={[x, z]} turn={Math.PI * s} scale={s} />
    ))}
    <Planted src={A + 'lantern.glb'} size={0.65} at={[-4.7, 2.77]} />
    <Planted src={A + 'lantern.glb'} size={0.65} at={[4.76, 2.77]} />
    <Planted src={A + 'cart.glb'} size={2.12} at={[0.35, 2.25]} turn={-0.18} />
  </>
);

/** 一棵树上的五个苹果：挂着时轻轻晃；摘下来划一道弧线落进推车，边飞边缩小 */
function Apples({ i, pickedAt }: { i: number; pickedAt?: number }) {
  const bunch = useRef<Group>(null!);
  const [x, z] = ORCHARD[i];
  useTick((t, still) => {
    const apples = bunch.current;
    if (pickedAt == null) {
      apples.position.y = 1.5 + (still ? 0 : Math.sin(t * 2.6 + i) * 0.043);
      return;
    }
    const move = still ? 1 : smooth((t - pickedAt) / FLIGHT);
    apples.position.set(lerp(x, 0.32 + (i - 1) * 0.35, move), lerp(1.5, 0.76 + (i % 2) * 0.16, move) + Math.sin(move * Math.PI) * 1.7, lerp(z + 0.58, 2.27, move));
    apples.scale.setScalar(lerp(1, 0.4, move));
  });
  return (
    <group ref={bunch} position={[x, 1.5, z + 0.58]}>
      {[0, 1, 2, 3, 4].map((k) => {
        const a = k * Math.PI * 0.4;
        return (
          <mesh key={k} position={[Math.cos(a) * 0.68, Math.sin(a) * 0.26, 0.2 + (k % 2) * 0.26]}>
            <icosahedronGeometry args={[0.18, 1]} /><Surface color={FRUIT[i]} />
            <mesh position={[0, 0.18, 0]}><icosahedronGeometry args={[0.065, 0]} /><Surface color="#537d43" /></mesh>
          </mesh>
        );
      })}
    </group>
  );
}

/** 一棵果树：树身随风微微摆，脚下一团影子，树上的苹果能点 */
function Tree({ i, pickedAt, onPick }: { i: number; pickedAt?: number; onPick: () => void }) {
  const trunk = useRef<Group>(null!);
  const [x, z] = ORCHARD[i];
  useTick((t, still) => { trunk.current.rotation.z = still ? 0 : Math.sin(t * 1.7 + i) * 0.018; });
  return (
    <>
      <Planted ref={trunk} src={A + (i === 1 ? 'tree-crooked.glb' : 'tree-high-round.glb')} size={i === 1 ? 2.75 : 3.4} at={[x, z]} turn={i * 0.45} />
      <Disc color="#697e53" at={[x, 0.203, z]} rx={1.2} rz={0.84} />
      <Apples i={i} pickedAt={pickedAt} />
      <Target name={NAMES[i]} position={[x, 1.5, z + 0.58]} width={104} height={82} disabled={pickedAt != null} onPress={onPick} />
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { pickedAt, pick } = useHarvest();
  return (
    <World sky="#aad6c4" eye={[8, 11, 14]} at={[0, 0.25, 0]} span={9.4}>
      <Plot />
      <Surroundings />
      {ORCHARD.map((_, i) => <Tree key={i} i={i} pickedAt={pickedAt[i]} onPick={() => pick(i)} />)}
    </World>
  );
}

export default {
  id: 'low-poly-diorama',
  name: '低多边形微缩',
  kind: '3D',
  about: '低模几何与玩具般的尺度。',
  title: '苹果满车',
  hint: '点击成熟的苹果，把车装满。',
  win: '苹果装满了',
  goal: ORCHARD.length,
  tokens: {
    style: 'low-poly',
    palette: { sky: '#aad6c4', surface: '#fff1cb', ink: '#253d3f', accent: '#17696b', 'on-accent': '#ffffff', danger: '#9c4031', success: '#276647', mid: '#579b8f', night: '#2f635b', ground: '#abbf80' },
    type: { weight: 600, serif: false },
    radii: [13, 30],
    border: 2,
    shadow: '0 4px 0 #4d695e',
  },
  css: `
#room { background: #9eb3a2; }
#identity h1 { color: #153b3c; }
#score { background: #faeac4; border-color: #37635e; }
#tools p { border: 2px solid #4c6d60; }
.target span { border-radius: 24px; box-shadow: 0 2px #54776e; }
.ga-button { border-block-end-width: 4px; }
.ga-toast { border-radius: 30px; }
.ga-hud { border-radius: 5px 28px 28px 5px; border-left-width: 5px; }
`,
  Scene,
} satisfies Pack;
