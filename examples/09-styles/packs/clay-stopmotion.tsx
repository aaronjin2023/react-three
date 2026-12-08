// 黏土定格 ·「轮到谁开窑」：三位窑工守一张工作台，压黏土模把钥匙往左或往右传，第三次要传到苔苔手里。
// 复刻自 Game-Anything 风格包 clay-stopmotion 的示例场景（MIT）；指纹的深浅取自 Kenney 的 CC0 色卡贴图。
import * as THREE from 'three';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'qi3d';
import { Html } from 'qi3d/kit';
import { Target, World, lerp, useImage, useNow, useRound, useTick } from '../host/index.ts';
import type { GroupProps, MeshProps, Pack, Vec3 } from '../host/index.ts';

const A = './assets/clay-stopmotion/';
const P = { sky: '#c9ae95', surface: '#f3ddba', ink: '#382b33', accent: '#8d3e35', 'on-accent': '#fff2db', danger: '#8c2945', success: '#366052', mid: '#ad614a', night: '#584555', ground: '#886054' };
const NAMES = ['苔苔', '麦麦', '果果'];
const SEATS = [-2.05, 0, 2.05]; // 三位窑工站的 x
const COATS = [P.success, P.surface, P.danger];
const FEET = [-0.22, 0.22];
// 各人头上那一样：苔苔的叶子、麦麦的饼帽、果果的发髻
const TOPS: { color: string; at: Vec3; size: Vec3; 'rotation-z'?: number }[] = [
  { color: P.success, at: [-0.23, 1.32, 0.02], size: [0.1, 0.34, 0.13], 'rotation-z': 0.6 },
  { color: P.mid, at: [0.2, 1.28, 0.06], size: [0.35, 0.09, 0.32] },
  { color: P.danger, at: [0.14, 1.51, -0.04], size: [0.16, 0.22, 0.16] },
];
const DIES = [{ step: -1, x: -1.28, color: P.success }, { step: 1, x: 1.28, color: P.mid }];
const PRESSES = 3;
// 一局的状态：压了几次、钥匙在谁手里，加上最近那一次交接——谁传出的（from）、压的哪个模（step）、什么时刻（at）
const START = { presses: 0, keeper: 1, from: 1, step: 0, at: -Infinity };

const FPS = 12, HANDOFF = 0.45; // 姿势一秒只换十二格；一次交接 0.45 秒
const REST = { exposure: 1, press: 0, lift: 0 };
// 一次交接的六格。exposure：钥匙走了多远；press：手和模子压下去多少；lift：钥匙抬多高
const FRAMES = [
  { exposure: 0, press: 0.45, lift: 0 },
  { exposure: 0, press: 1, lift: 0 },
  { exposure: 0.33, press: 0.48, lift: 0.38 },
  { exposure: 0.68, press: 0, lift: 0.38 },
  REST,
  { exposure: 1, press: 0.15, lift: 0 },
];
const pose = (age: number, still: boolean) => (still || age >= HANDOFF ? REST : FRAMES[Math.floor(Math.max(0, age) * FPS)]);

const turnHint = (name: string) => `轮到${name}。压模传钥匙，第三次把钥匙传给苔苔。`;

// ---------- 造型 ----------

/** 指纹：一张灰度高度图上三处椭圆涡纹，各从色卡上取一格定深浅 */
function thumbMarks(pigment: HTMLImageElement) {
  const size = 128;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(pigment, 0, 0, 4, 4);
  const pigments = g.getImageData(0, 0, 4, 4).data;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  for (const [index, x, y] of [[3, 28, 28], [8, 96, 49], [11, 54, 101]]) {
    g.save();
    g.translate(x, y);
    g.rotate(index * 0.43);
    const tone = 110 + Math.round(pigments[index * 4] / 16);
    g.strokeStyle = `rgba(${tone},${tone},${tone},.65)`;
    g.lineWidth = 1.05;
    for (let ring = 1; ring <= 5; ring++) {
      g.beginPath();
      g.ellipse(0, 0, 4.6 * ring, 3.2 * ring, 0, ring * 0.22, 4.6 + ring * 0.14);
      g.stroke();
    }
    g.restore();
  }
  return new THREE.CanvasTexture(canvas);
}

/** 脚下的软影：中间实、往外散开的一团 */
function softShade() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,.64)');
  fade.addColorStop(0.42, 'rgba(255,255,255,.44)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

/** 捏过的球：表面有一点不匀的起伏 */
function pinched() {
  const blob = new THREE.SphereGeometry(1, 20, 12);
  const at = blob.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i);
    const press = 1 + 0.04 * Math.sin(x * 7 + z * 4) * Math.cos(y * 6 - z);
    at.setXYZ(i, x * press, y * press, z * press);
  }
  blob.computeVertexNormals();
  return blob;
}

/** 抹圆了棱角的方块（工作台）：每个顶点收到离内核 radius 远的地方，法线也跟着朝外 */
function softBox(width: number, height: number, depth: number, radius: number) {
  const box = new THREE.BoxGeometry(width, height, depth, 8, 4, 8);
  const { position, normal } = box.attributes;
  const core = new THREE.Vector3(width / 2 - radius, height / 2 - radius, depth / 2 - radius);
  const floor = core.clone().negate(), inner = new THREE.Vector3(), vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    inner.copy(vertex).clamp(floor, core);
    vertex.sub(inner).normalize();
    normal.setXYZ(i, vertex.x, vertex.y, vertex.z);
    vertex.multiplyScalar(radius).add(inner);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  return box;
}

// ---------- 玩法 ----------

/** 这一局传到哪了：压了几次、钥匙在谁手里、上一次是从谁那儿往哪边传的、第几秒传的 */
type Round = typeof START;

/** 传钥匙：压左边的模往左传、右边的往右传，压满三次这一局就结束；钥匙没落到苔苔手里，结果换一句 */
function useHandoffs() {
  const [round, setRound] = useState(START);
  const { progress, hint } = useRound();
  const now = useNow();
  const press = (step: number) => {
    const next = { presses: round.presses + 1, keeper: (round.keeper + step + 3) % 3, from: round.keeper, step, at: now() };
    const name = NAMES[next.keeper], last = next.presses === PRESSES;
    setRound(next);
    hint(last ? `${name}来开窑。` : turnHint(name));
    progress(next.presses, last && next.keeper ? `钥匙传给了${name}。再试一次，把钥匙传给苔苔。` : undefined);
  };
  return { round, press };
}

// ---------- 部件 ----------

/** 这一场共用的几何和贴图：Scene 用 useNewKit() 做一份放进 Kit，各部件用 useKit() 取 */
const Kit = createContext<ReturnType<typeof useNewKit> | null>(null);

function useKit() {
  const kit = useContext(Kit);
  if (!kit) throw new Error('要放在 <Kit.Provider> 里面');
  return kit;
}

function useNewKit() {
  const pigment = useImage(A + 'Textures/colormap.png');
  const kit = useMemo(() => ({
    ball: new THREE.SphereGeometry(1, 20, 12),
    blob: pinched(),
    bench: softBox(8.4, 0.46, 5.75, 0.21),
    bump: thumbMarks(pigment),
    shade: softShade(),
  }), [pigment]);
  useEffect(() => () => { for (const made of Object.values(kit)) made.dispose(); }, [kit]);
  return kit;
}

/** 黏土的质地：粗、不反光，带指纹；plain 是抹平的小件，不带指纹 */
function Clay({ color, plain = false }: { color: string; plain?: boolean }) {
  const { bump } = useKit();
  return <meshStandardMaterial color={color} roughness={0.86} metalness={0} bumpMap={plain ? null : bump} bumpScale={0.026} />;
}

/** 一团黏土：捏过的球压成 size 的大小；plain 用光球（眼睛、鼻子、鞋、窑口） */
function Bead({ color, at, size, plain = false, ...props }: { color: string; at: Vec3; size: Vec3; plain?: boolean } & Omit<MeshProps, 'position' | 'scale' | 'geometry'>) {
  const { ball, blob } = useKit();
  return (
    <mesh geometry={plain ? ball : blob} position={at} scale={size} {...props}><Clay color={color} plain={plain} /></mesh>
  );
}

/** 贴在台面上的一团软影，size = [x 半径, z 半径] */
function Contact({ at, size }: { at: Vec3; size: [rx: number, rz: number] }) {
  const { shade } = useKit();
  return (
    <mesh position={at} rotation-x={-Math.PI / 2} scale={[...size, 1]}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial map={shade} color={P.ink} transparent depthWrite={false} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
    </mesh>
  );
}

/** 脚边的名牌；轮到谁，谁的名牌换成强调色。提示语已经报了轮到谁，名牌不再给读屏念一遍 */
function Nameplate({ name, turn, ...props }: { name: string; turn: boolean } & GroupProps) {
  const badge = useMemo(() => {
    const span = document.createElement('span');
    span.className = 'keeper-name';
    span.setAttribute('aria-hidden', 'true');
    span.textContent = name;
    return span;
  }, [name]);
  useEffect(() => { badge.toggleAttribute('data-turn', turn); });
  return <Html element={badge} {...props} />;
}

function Keeper({ i, round }: { i: number; round: Round }) {
  const upper = useRef<THREE.Group>(null!), hand = useRef<THREE.Mesh>(null!);
  const coat = COATS[i], turn = round.keeper === i;
  useTick((t, still) => {
    const stamp = round.from === i ? pose(t - round.at, still).press : 0;
    const idle = turn && !still ? Math.sin(Math.floor(t * FPS) * 0.32) * 0.032 : 0;
    // 只动上半身，脚一直踩在台面上
    upper.current.rotation.x = 0.25 * stamp + idle;
    upper.current.rotation.z = -(i - 1) * idle * 0.72;
    hand.current.position.y = 0.48 - 0.34 * stamp;
    hand.current.position.z = 0.12 + 0.24 * stamp;
  });
  return (
    <group position={[SEATS[i], 0, 0]}>
      {FEET.map((x) => <Contact key={x} at={[x, 0.006, 0.25]} size={[0.34, 0.31]} />)}
      {FEET.map((x) => <Bead key={x} color={P.night} at={[x, 0.135, 0.25]} size={[0.205, 0.135, 0.3]} plain />)}
      <group ref={upper} position={[0, 0.25, 0]}>
        <Bead color={coat} at={[0, 0.39, -0.03]} size={[0.52, 0.51, 0.39]} />
        <Bead color={P.ground} at={[0, 0.91, -0.02]} size={[0.43, 0.41, 0.36]} />
        <Bead color={coat} at={[0, 1.15, -0.04]} size={[0.47, 0.19 + i * 0.04, 0.37]} />
        <Bead {...TOPS[i]} />
        {[-0.15, 0.15].map((x) => <Bead key={x} color={P.ink} at={[x, 0.95, 0.307]} size={[0.05, 0.061, 0.034]} plain />)}
        <Bead color={P.mid} at={[0, 0.855, 0.315]} size={[0.077, 0.064, 0.062]} plain />
        <Bead color={coat} at={[-0.4, 0.48, 0.12]} size={[0.18, 0.21, 0.17]} />
        <Bead ref={hand} color={coat} at={[0.4, 0.48, 0.12]} size={[0.18, 0.21, 0.17]} />
      </group>
      <Nameplate name={NAMES[i]} turn={turn} position={[0, 0.025, 0.95]} />
    </group>
  );
}

/** 钥匙：从传出的人脚边抬起来，斜着递到接的人脚边 */
function Key({ round }: { round: Round }) {
  const key = useRef<THREE.Group>(null!);
  useTick((t, still) => {
    const { exposure, lift } = pose(t - round.at, still);
    const from = SEATS[round.from], to = SEATS[round.keeper];
    key.current.position.set(lerp(from, to, exposure), 0.128 + lift, 0.76);
    key.current.rotation.z = lift ? (to - from) * 0.16 : 0;
  });
  return (
    <group ref={key} position={[0, 0.128, 0.76]}>
      <mesh position={[0, 0.38, 0]} rotation-x={-0.1}><torusGeometry args={[0.18, 0.06, 8, 20]} /><Clay color={P.surface} /></mesh>
      <Bead color={P.surface} at={[0, 0.14, 0]} size={[0.055, 0.16, 0.055]} />
      <Bead color={P.surface} at={[0.09, 0.07, 0]} size={[0.11, 0.046, 0.05]} />
    </group>
  );
}

/** 一块黏土模：压哪块，哪块的面和指窝跟着手沉一下；牌子上写这一下会传给谁 */
function Die({ step, x, color, round, onPress }: { step: number; x: number; color: string; round: Round; onPress: (step: number) => void }) {
  const top = useRef<THREE.Mesh>(null!), dimple = useRef<THREE.Mesh>(null!);
  const pressed = round.step === step;
  useTick((t, still) => {
    const depth = pressed ? 0.085 * pose(t - round.at, still).press : 0;
    top.current.position.y = 0.283 - depth;
    dimple.current.position.y = 0.447 - depth;
  });
  return (
    <group position={[x, 0, 0]}>
      <Contact at={[0, 0.006, 1.93]} size={[0.81, 0.63]} />
      <Bead color={P.night} at={[0, 0.122, 1.93]} size={[0.73, 0.125, 0.55]} />
      <Bead ref={top} color={color} at={[0, 0.283, 1.93]} size={[0.68, 0.18, 0.51]} />
      <Bead ref={dimple} color={P.surface} at={[0, 0.447, 1.98]} size={[0.3, 0.046, 0.18]} plain />
      {/* 三次压完，模子上的牌子收掉，把台面让给结果 */}
      {round.presses < PRESSES && (
        <Target name={`传给${NAMES[(round.keeper + step + 3) % 3]}`} position={[0, 0.34, 1.93]} width={142} height={88}
          className={pressed ? 'pressed' : ''} onPress={() => onPress(step)} />
      )}
    </group>
  );
}

/** 这个画风自己的灯：比别的场景暗一档，好让指纹的起伏显出来 */
const LAMPS = (
  <>
    <hemisphereLight args={[P.surface, P.night, 1.45]} />
    <directionalLight color={P['on-accent']} intensity={1.75} position={[-3.5, 6, 4]} />
  </>
);

/** 工作台和台上不动的东西：后面的窑（kilnLit 时窑口亮起来）、烟囱、左边的料盆、右边三块备用的泥 */
function Workshop({ kilnLit }: { kilnLit: boolean }) {
  const { bench } = useKit();
  return (
    <>
      <mesh geometry={bench} position={[0, -0.23, 0.1]}><Clay color={P.ground} /></mesh>
      <Bead color={P.mid} at={[0, 0.55, -2.46]} size={[1.24, 1.1, 0.71]} rotation-z={-0.04} />
      <Bead color={P.night} at={[0, 0.43, -1.86]} size={[0.77, 0.69, 0.18]} plain />
      <Bead color={kilnLit ? P.accent : P.ground} at={[0, 0.38, -1.73]} size={[0.56, 0.46, 0.15]} plain />
      <Bead color={P.mid} at={[0.92, 1.24, -2.39]} size={[0.25, 0.74, 0.26]} />
      <Bead color={P.surface} at={[-3.1, 0.32, -1.59]} size={[0.64, 0.34, 0.55]} />
      <Bead color={P.ink} at={[-3.1, 0.52, -1.32]} size={[0.47, 0.14, 0.42]} plain />
      <Bead color={P.mid} at={[-3.1, 0.57, -1.26]} size={[0.41, 0.11, 0.36]} />
      {([[2.82, P.surface], [3.33, P.success], [3.56, P.mid]] as const).map(([x, color]) => (
        <Bead key={x} color={color} at={[x, 0.16, -1.46]} size={[0.31, 0.16, 0.34]} />
      ))}
    </>
  );
}

/** 三位窑工脚前各一块放钥匙的垫子；钥匙在谁那儿（keeper），谁的垫子鼓一点、外面套一个圈 */
function Pads({ keeper }: { keeper: number }) {
  return (
    <>
      {SEATS.map((x, i) => (
        <Bead key={x} color={[P.success, P.mid, P.danger][i]} at={[x, 0.064, 0.76]} size={[0.28, i === keeper ? 0.073 : 0.062, 0.2]} />
      ))}
      <mesh position={[SEATS[keeper], 0.012, 0.76]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.33, 0.38, 28]} /><meshBasicMaterial color={P.accent} />
      </mesh>
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const kit = useNewKit();
  const { round, press } = useHandoffs();
  return (
    <Kit.Provider value={kit}>
      <World sky={P.sky} eye={[0, 5.8, 10.4]} at={[0, 0.48, 0]} span={5.05} lights={LAMPS}>
        <Workshop kilnLit={round.presses === PRESSES} />
        {SEATS.map((x, i) => <Keeper key={x} i={i} round={round} />)}
        <Pads keeper={round.keeper} />
        <Key round={round} />
        {DIES.map((die) => <Die key={die.step} {...die} round={round} onPress={press} />)}
      </World>
    </Kit.Provider>
  );
}

export default {
  id: 'clay-stopmotion',
  name: '黏土定格',
  kind: '3D',
  about: '三位窑工共用一张工作台。压三次黏土模，决定最后由谁拿钥匙开窑。指腹压痕、柔和脚影和定格姿势让交接有分量。',
  title: '轮到谁开窑',
  hint: turnHint(NAMES[START.keeper]),
  win: '钥匙传给苔苔了！开窑吧。',
  goal: PRESSES,
  tokens: {
    style: 'clay-stopmotion',
    palette: P,
    type: { weight: 600, serif: false },
    radii: [12, 24],
    border: 2,
    shadow: '0 3px 0 #584555',
  },
  css: `
#room { background: var(--ga-sky); }
#identity { gap: 5px; }
#identity h1 { font-size: clamp(22px, 6cqw, 54px); }
#tools p { font-size: clamp(14px, 2.4cqw, 16px); }
#result { bottom: 15%; }
#result:not([hidden]) { animation-duration: 450ms; animation-timing-function: steps(5, end); }
.target span { border-radius: var(--ga-radius-action); font-size: clamp(13px, 2.1cqw, 16px); }
.pressed .target span { background: var(--ga-accent); color: var(--ga-on-accent); }
.keeper-name {
  display: block; padding: .10em .55em; white-space: nowrap; font-size: clamp(12px, 2cqw, 16px);
  color: var(--ga-ink); background: var(--ga-surface); border: 1px solid var(--ga-night); border-radius: var(--ga-radius-action);
}
.keeper-name[data-turn] { color: var(--ga-on-accent); background: var(--ga-accent); border-color: var(--ga-accent); }
.ga-button { border-block-end-width: 4px; }
.ga-hud { background: var(--ga-surface); color: var(--ga-ink); }
.ga-toast { border-color: var(--ga-ink); border-block-end-width: 4px; }
`,
  Scene,
} satisfies Pack;
