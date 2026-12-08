// 卡通三维 ·「踩线起跳」：滑手来回滑，经过黄环的那一刻点起跳，连成三个动作。
// 复刻自 Game-Anything 风格包 toon-3d 的示例场景（MIT）；模型是 Kenney 的 CC0 素材。
import type { Group, Mesh } from 'three';
import { useRef, useState } from 'qi3d';
import { Ball, Block, Disc, Piece, Surface, Target, World, lerp, smooth, useNow, useRound, useStill, useTick } from '../host/index.ts';
import type { Pack } from '../host/index.ts';

const A = './assets/toon-3d/';
const PLUM = '#443756', PEACH = '#e9ae87', CREAM = '#fff1c4', YELLOW = '#ffe462';
const LAP = 2.8, OPEN = [1.05, 1.76]; // 滑一趟的秒数；其中这一段正好在黄环里
const AIR = 0.67; // 一跳在空中的时间
const DASHES = [-3.88, -3.45, -3.02, -2.59, -2.16, -1.73, -1.3, -0.87, 0.87, 1.3, 1.73, 2.16, 2.59, 3.02, 3.45, 3.88];
const BLUFFS = ['#8880b0', '#a28bb9', '#ba9bb9'];

// ---------- 玩法 ----------

/** 这一趟滑了多久：每跳一次，落地那一刻重新出发 */
const lapTime = (t: number, jumpedAt?: number) => (jumpedAt == null ? t : t - jumpedAt - AIR);
const inGate = (lap: number) => lap % LAP > OPEN[0] && lap % LAP < OPEN[1];

/** 滑手这一刻在哪：x 是沿滑道的位置，height 是离地多高 */
function ride(t: number, jumpedAt: number | undefined, still: boolean) {
  if (still) return { x: 0.04, height: 0 };
  const air = jumpedAt == null ? AIR : t - jumpedAt;
  if (air < AIR) return { x: smooth(air / AIR) * 3.92, height: Math.sin(Math.PI * smooth(air / AIR)) * 1.43 };
  return { x: lerp(-4.1, 4.1, (Math.max(0, lapTime(t, jumpedAt)) % LAP) / LAP), height: 0 };
}

/** 起跳：记下每一跳的时刻。人还在空中不接下一跳；不在黄环里起跳算点错 */
function useJumps() {
  const [jumps, setJumps] = useState<number[]>([]); // 每一跳是第几秒起的
  const { progress, miss } = useRound();
  const now = useNow(), still = useStill();
  const jumpedAt = jumps.at(-1);
  const jump = () => {
    const t = now();
    if (!still && jumpedAt != null && t - jumpedAt < 0.64) return;
    if (!still && !inGate(lapTime(t, jumpedAt))) return miss('等滑手到黄环再点。');
    setJumps([...jumps, t]);
    progress(jumps.length + 1);
  };
  return { jumpedAt, jump };
}

// ---------- 部件 ----------

/** 滑板场：台基、场地和边线、中间一排虚线、远处的山和太阳、坡道和栏杆 */
const Park = () => (
  <>
    <Block color={PLUM} at={[0, -0.46, 0]} size={[11.65, 0.68, 7.1]} />
    <Block color={PEACH} at={[0, -0.035, 0]} size={[11.65, 0.2, 7.1]} />
    <Block color="#bc7c9b" at={[0, 0.08, 0]} size={[10.72, 0.038, 5.95]} flat />
    {[-2.93, 2.93].map((z) => <Block key={z} color={CREAM} at={[0, 0.104, z]} size={[10.74, 0.007, 0.049]} flat />)}
    {[-5.32, 5.32].map((x) => <Block key={x} color={CREAM} at={[x, 0.106, 0]} size={[0.049, 0.007, 5.87]} flat />)}
    {DASHES.map((x) => <Block key={x} color="#f5d4a3" at={[x, 0.108, 0.98]} size={[0.24, 0.011, 0.034]} flat />)}
    {Array.from({ length: 13 }, (_, i) => (
      <mesh key={i} position={[-21 + i * 3.1, -0.4, -11 - (i % 3)]} rotation-y={0.3 + i * 0.2}>
        <coneGeometry args={[3 + (i % 3), 3.5 + (i % 5), 3]} /><Surface color={BLUFFS[i % 3]} />
      </mesh>
    ))}
    <Ball color="#f9cda0" at={[-8, 5, -13]} r={1.96} flat scale={[1, 1, 0.2]} />
    <Piece src={A + 'ramp.glb'} size={4.2} position={[-3.1, 0.105, -1.3]} rotation-y={Math.PI / 2} />
    <Piece src={A + 'rail.glb'} size={2.5} position={[1.45, 0.105, -0.82]} rotation-y={Math.PI / 2} />
  </>
);

/** 滑手和滑板：平时匀速滑过去；起跳后腾空前翻，板子跟着翘，脚下的影子变小 */
function Skater({ jumpedAt }: { jumpedAt?: number }) {
  const body = useRef<Group>(null!), board = useRef<Group>(null!), shadow = useRef<Mesh>(null!);
  useTick((t, still) => {
    const { x, height } = ride(t, jumpedAt, still);
    body.current.position.set(x, 0.14 + height, 0.96);
    body.current.rotation.z = height * 0.42;
    board.current.rotation.x = height * 0.25;
    shadow.current.position.x = x;
    shadow.current.scale.set(0.52 - height * 0.1, 0.23 - height * 0.04, 1);
  });
  return (
    <>
      <group ref={body} position={[0, 0.13, 0.96]}>
        <Piece src={A + 'rider.glb'} size={1.74} position={[0, 0.13, 0]} rotation-y={Math.PI / 2} />
        <Piece ref={board} src={A + 'board.glb'} size={0.95} rotation-y={Math.PI / 2} />
      </group>
      <Disc ref={shadow} color="#8b607f" at={[0, 0.12, 0.96]} rx={0.52} rz={0.23} />
    </>
  );
}

/** 黄环：滑手正好在里面时胀大一圈，这时候点它起跳 */
function Gate({ jumpedAt, onJump }: { jumpedAt?: number; onJump: () => void }) {
  const ring = useRef<Mesh>(null!);
  useTick((t, still) => { ring.current.scale.setScalar(!still && inGate(Math.max(0, lapTime(t, jumpedAt))) ? 1.14 : 1); });
  return (
    <>
      <mesh ref={ring} position={[0, 1.02, 0.98]} rotation-y={-0.12}>
        <torusGeometry args={[0.55, 0.05, 8, 36]} /><Surface color={YELLOW} flat />
      </mesh>
      <Target name="起跳" position={[0, 1.02, 0.98]} width={125} height={112} onPress={onJump} />
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { jumpedAt, jump } = useJumps();
  return (
    <World sky="#aaa6d7" eye={[6, 4.8, 12]} at={[0, 1, 0]} span={9.1}>
      <Park />
      <Skater jumpedAt={jumpedAt} />
      <Gate jumpedAt={jumpedAt} onJump={jump} />
    </World>
  );
}

export default {
  id: 'toon-3d',
  name: '卡通三维',
  kind: '3D',
  about: '硬边明暗与夸张动作。',
  title: '踩线起跳',
  hint: '滑手经过黄环时，点一下起跳。',
  win: '三个动作顺利完成',
  goal: 3,
  tokens: {
    style: 'cel-shaded',
    palette: { sky: '#b5b3ef', surface: '#fbeeb9', ink: '#302350', accent: '#855239', 'on-accent': '#ffffff', danger: '#ab3563', success: '#2e695e', mid: '#6354b1', night: '#3e2f58', ground: '#b89dce' },
    type: { weight: 700, serif: false },
    radii: [1, 16],
    border: 2,
    shadow: '4px 4px 0 #392c50',
  },
  css: `
#room { background: #aaa6d7; }
#identity h1 { color: #36244d; font-style: italic; letter-spacing: -.03em; }
#tools p { border-left: 7px solid #ab3563; }
#score { padding-inline: 1em; }
.target span { border-inline-start: 6px solid #ab3563; background: #faef9d; }
.ga-button { border-radius: 1px 1px 15px 1px; }
.ga-hud { font-style: italic; border-inline-start-width: 8px; border-inline-start-color: var(--ga-danger); }
.ga-toast { border-inline-start: 7px solid var(--ga-danger); }
`,
  Scene,
} satisfies Pack;
