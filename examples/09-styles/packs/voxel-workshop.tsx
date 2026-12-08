// 体素工坊 ·「小窑开炉」：四块陶坯，照亮起的订单选压模，坯进窑烧一拍，落到架上或废料槽。
// 复刻自 Game-Anything 风格包 voxel-workshop 的示例场景（MIT）；提灯是 Kenney 的 CC0 素材。
import * as THREE from 'three';
import { ErrorBoundary, Suspense, useEffect, useMemo, useRef, useState, useThree } from 'qi3d';
import type { QiNode } from 'qi3d';
import { Camera } from 'qi3d/kit';
import { Block, Piece, Target, lerp, smooth, useNow, useRound, useSteps, useStill, useTick } from '../host/index.ts';
import type { BlockProps, GroupProps, Pack, Vec3 } from '../host/index.ts';

const CELL = 0.25; // 工坊按四分之一单位的格子砌
const g = (x: number, y: number, z: number): Vec3 => [x * CELL, y * CELL, z * CELL];

type Shape = 'tile' | 'step';
type Phase = 'press' | 'load' | 'fire' | 'deliver';
/** 账：架上摆了什么、废料槽里扔了什么、还剩几块坯、这一班的结局 */
type Shift = { trays: Shape[]; scraps: Shape[]; stock: number; status: 'playing' | 'won' | 'lost' };
/** 路上的那一件：什么形状、落定后的账、合不合订单、第几秒压下去的 */
type Shot = { shape: Shape; next: Shift; accepted: boolean; start: number };

const ORDER: Shape[] = ['tile', 'step', 'tile'];
const STOCK = 4;
const PRESS: Record<Shape, Vec3> = { tile: g(-9, 3, 10), step: g(9, 3, 10) };
const KILN = g(0, 3, 1);
const RACK = [-6, 0, 6].map((x) => g(x, 6, -11));
const SCRAP = g(15, 2, 1);
const SEAT = 0.21, LOAD = 0.51, FIRE = 0.73, LAND = 1.08; // 一件坯压实、进窑、烧完、落位的时刻（秒）
const PHASES: Phase[] = ['press', 'load', 'fire', 'deliver']; // 对应上面四段
const OPENING: Shift = { trays: [], scraps: [], stock: STOCK, status: 'playing' }; // 开工时的账：架上、废料槽、剩几块坯
const SHAPES: Record<Shape, [x: number, floor: number, z: number, w: number, h: number, d: number][]> = {
  tile: [[0, 0, 0, 3, 1, 3]],
  step: [[0, 0, 0, 4, 1, 3], [-0.5, 1, 0, 3, 1, 3], [-1, 2, 0, 2, 1, 3]],
};
const NAMES = { tile: '方片模', step: '阶梯模' };
const NEXT = { tile: '下一件是方片。', step: '下一件是阶梯。' };

const SAND = '#e4ceaf', SHADOW = '#8a634d', BRASS = '#ffd166';
const EDGE = '#483138', WOOD = '#a57554', BOARD = '#bd9671', QUIET = '#d1ad83', METAL = '#215952', TERRA = '#a6583c';
const IVORY = '#fff1d8', CLAY = '#c78c60', GLAZE = '#27634e', FAULT = '#973d31';
const FLAT = [SAND, SHADOW, BRASS]; // 沙地、影子、黄铜不受光，其余是哑光

const blank = (shape: Shape) => (shape === 'tile' ? IVORY : CLAY); // 样品和订单牌的颜色
const fired = (shape: Shape) => (shape === 'tile' ? IVORY : GLAZE);
const signAt = ([x, , z]: Vec3): Vec3 => [x, 2.24, z - 0.48];
const scrapAt = (i: number): Vec3 => [SCRAP[0], SCRAP[1], SCRAP[2] + i * 0.56];

// ---------- 规则 ----------

/** 压一块坯：形状对上亮着的订单就上架，否则进废料槽；剩下的坯填不满订单就输了 */
function place(shift: Shift, shape: Shape): Shift {
  const right = shape === ORDER[shift.trays.length];
  const trays = right ? [...shift.trays, shape] : shift.trays;
  const scraps = right ? shift.scraps : [...shift.scraps, shape];
  const stock = shift.stock - 1;
  const status = trays.length === ORDER.length ? 'won' : stock < ORDER.length - trays.length ? 'lost' : 'playing';
  return { trays, scraps, stock, status };
}

/** 一件坯从压下去那一刻起过了 age 秒，飞到哪了：先在压模上压实，跳进窑，烧一拍，再跳到 to */
function flight(shape: Shape, to: Vec3, age: number): Vec3 {
  const from = PRESS[shape];
  const hop = (a: Vec3, b: Vec3, ratio: number, lift: number): Vec3 => {
    const eased = smooth(ratio);
    return [lerp(a[0], b[0], eased), lerp(a[1], b[1], eased) + Math.sin(Math.PI * eased) * lift, lerp(a[2], b[2], eased)];
  };
  if (age < SEAT) return [from[0], from[1] + (1 - smooth(age / SEAT)) * 0.65, from[2]];
  if (age < LOAD) return hop(from, KILN, (age - SEAT) / (LOAD - SEAT), 0.35);
  if (age < FIRE) return KILN;
  return hop(KILN, to, (age - FIRE) / (LAND - FIRE), 0.62);
}

// ---------- 玩法 ----------

/**
 * 开炉：shift 是落定的账；shot 是正在路上的那一件 { shape, next（落定后的账）, accepted, start, phase }，没有就是 null。
 * 路上的那件落位了才记账；减少动效时不飞，直接记。
 */
function useKiln() {
  const [shift, setShift] = useState(OPENING);
  const [shot, setShot] = useState<Shot | null>(null);
  const { progress, lose, hint } = useRound();
  const now = useNow(), still = useStill();
  const step = useSteps(shot ? shot.start : null, [SEAT, LOAD, FIRE, LAND]);
  const landed = shot != null && step === PHASES.length;

  const settle = ({ next, accepted }: Shot) => {
    setShift(next);
    setShot(null);
    if (accepted) progress(next.trays.length);
    if (next.status === 'lost') {
      lose('陶坯不够，订单未完成。');
      hint('窑火熄了。');
    } else if (next.status === 'won') hint('炉工封好了箱子。');
    else hint(accepted ? NEXT[ORDER[next.trays.length]] : '这件进了废料槽。看亮起的形状。');
  };
  useEffect(() => { if (landed) settle(shot); }, [landed]);

  const press = (shape: Shape) => {
    if (shot) return; // 上一件还在路上
    const next = place(shift, shape);
    const pressed: Shot = { shape, next, accepted: next.trays.length > shift.trays.length, start: now() };
    if (still) return settle(pressed);
    setShot(pressed);
    hint('进窑烧制……');
  };
  return { shift, shot: shot && { ...shot, phase: PHASES[Math.min(step, PHASES.length - 1)] }, press };
}

// ---------- 部件 ----------

/** 一块体素：沙地、影子、黄铜不受光，其余是哑光 */
const Cube = ({ color, ...props }: Omit<BlockProps, 'color' | 'flat'> & { color: string }) => <Block color={color} flat={FLAT.includes(color)} {...props} />;

/** 照画面的宽高比取景：台座和最高的架子分开量，免得给整块底面留白；竖屏时俯得更深 */
function frame(aspect: number) {
  const position: Vec3 = aspect < 0.85 ? [3.2, 17, 17] : [6, 11, 17];
  const probe = new THREE.Camera();
  probe.position.set(...position);
  probe.lookAt(0, 1, 0);
  probe.updateMatrixWorld();
  const seen = new THREE.Box2(), point = new THREE.Vector3();
  const mark = (x: number, y: number, z: number) => seen.expandByPoint(point.set(x, y, z).applyMatrix4(probe.matrixWorldInverse));
  for (const y of [-0.9, 0]) for (const x of [-5.6, 5.6]) for (const z of [-4.3, 4.3]) mark(x, y, z);
  for (const x of [-4.5, 4.5]) mark(x, 3.1, -3.4);
  const size = seen.getSize(new THREE.Vector2()), mid = seen.getCenter(new THREE.Vector2());
  const half = Math.max(size.x / (0.93 * aspect), size.y / 0.7) / 2;
  return { position, left: mid.x - half * aspect, right: mid.x + half * aspect, top: mid.y + half, bottom: mid.y - half };
}

/** 这个画风自己的舞台：灯比公用的 World 暗一档，镜头跟着画面比例取景 */
function Room({ children }: { children?: QiNode }) {
  const { width, height } = useThree((state) => state.size);
  const view = useMemo(() => frame(width / height), [width, height]);
  return (
    <>
      <color attach="background" args={[SAND]} />
      <Camera orthographic manual lookAt={[0, 1, 0]} near={0.1} far={90} {...view} />
      <hemisphereLight args={['#fff0d5', EDGE, 1.65]} />
      <directionalLight color="#ffe6c4" intensity={2.4} position={[-4, 8, 5]} />
      {children}
    </>
  );
}

/** 一件坯：方片一层，阶梯三层；原点在它底面的落点上 */
const Clay = ({ shape, color, ...props }: { shape: Shape; color: string } & GroupProps) => (
  <group {...props}>
    {SHAPES[shape].map(([x, floor, z, w, h, d]) => <Cube key={floor} color={color} at={g(x, floor + h / 2, z)} size={g(w, h, d)} />)}
  </group>
);

function Bench() {
  return (
    <>
      <Cube color={SAND} at={[0, -0.91, 0]} size={[132, 0.08, 132]} />
      <Cube color={SHADOW} at={g(0.5, -3.4, 0.75)} size={g(44, 0.12, 35)} />
      <Cube color={EDGE} at={g(0, -2, 0)} size={g(42, 3, 33)} />
      <Cube color={WOOD} at={g(0, -0.5, 0)} size={g(42, 1, 33)} />
      <Cube color={BOARD} at={g(0, 0.16, 0)} size={g(39, 0.32, 30)} />
      {/* 干活的这一条是台面上最大的一块素色 */}
      <Cube color={QUIET} at={g(0, 0.35, 0.75)} size={g(26, 0.08, 24)} />
      <Cube color={EDGE} at={g(0, 1.75, -15)} size={g(40, 3.5, 1)} />
      <Cube color={WOOD} at={g(0, 3.7, -15)} size={g(40, 0.5, 1.5)} />
      <Cube color={EDGE} at={g(0, 3, -11)} size={g(22, 6, 5)} />
      <Cube color={METAL} at={g(0, 5.5, -11)} size={g(20, 1, 4.5)} />
      <Cube color={WOOD} at={g(0, 8, -14.4)} size={g(22, 4, 1)} />
      <Cube color={METAL} at={g(0, 10.25, -14.4)} size={g(22, 0.5, 1.5)} />
      <Cube color={EDGE} at={g(0, 1.5, 1)} size={g(10, 2.5, 9)} />
      <Cube color={TERRA} at={g(0, 2.75, 1)} size={g(9.5, 0.5, 8.5)} />
      <Cube color={SHADOW} at={g(0, 3, 1)} size={g(4.75, 0.012, 4.75)} />
      <Cube color={TERRA} at={g(-3.9, 3.5, 0.75)} size={g(1.2, 1, 7.5)} />
      <Cube color={TERRA} at={g(3.9, 3.5, 0.75)} size={g(1.2, 1, 7.5)} />
      <Cube color={TERRA} at={g(0, 3.5, -2.5)} size={g(6.6, 1, 1)} />
      <Cube color={SHADOW} at={g(0, 1.42, 5.53)} size={g(3, 1, 0.07)} />
      <Cube color={WOOD} at={g(-15, 0.96, 1)} size={g(5, 1.6, 6)} />
      <Cube color={SHADOW} at={g(-15, 1.8, 1)} size={g(4.4, 0.08, 5.4)} />
      <Cube color={WOOD} at={g(15, 1.15, 1.5)} size={g(5.25, 1.7, 7)} />
      <Cube color={SHADOW} at={g(15, 2, 1.5)} size={g(4.6, 0.012, 6.4)} />
      <Cube color={WOOD} at={g(15, 2.45, -2.05)} size={g(5.25, 0.9, 0.5)} />
      <Cube color={WOOD} at={g(17.45, 2.45, 1.5)} size={g(0.4, 0.9, 6.6)} />
      <Cube color={WOOD} at={g(14, 1, -11)} size={g(4, 1.4, 4)} />
      <Cube color={METAL} at={g(14, 1.8, -11)} size={g(4, 0.2, 4)} />
      <Cube color={EDGE} at={g(-15, 1.15, -10)} size={g(4, 1.8, 4)} />
      <Cube color={WOOD} at={g(-15, 2.25, -10)} size={g(4.25, 0.5, 4.25)} />
      {RACK.map(([x, y, z], i) => (
        <group key={i}>
          <Cube color={SHADOW} at={[x, y - 0.03, z]} size={[1.25, 0.06, 0.96]} />
          <Cube color={IVORY} at={[x, 2.18, z - 0.48]} size={[1.25, 0.12, 0.45]} />
          <Clay shape={ORDER[i]} color={blank(ORDER[i])} position={signAt(RACK[i])} scale={0.93} />
        </group>
      ))}
      {[-3.35, -1.6, 0.5, 2.77].map((z) => [-4.86, 4.86].map((x) => <Cube key={`${x},${z}`} color={WOOD} at={[x, 0.08, z]} size={[0.6, 0.15, 1.08]} />))}
      {[-4.7, -3.7, -2.7, -1.7, -0.7, 0.3, 1.3, 2.3, 3.3, 4.3].map((x) => <Cube key={x} color={WOOD} at={[x, -0.3, 4.13]} size={[0.46, 0.17, 0.028]} />)}
      {[-0.89, 0.89].map((x) => [1.46, 1.83, 2.14, 2.48].map((z) => <Cube key={`${x},${z}`} color={BOARD} at={[x, 0.103, z]} size={[0.093, 0.014, 0.16]} />))}
    </>
  );
}

/** 一台压模：压下去的那一拍（pressedAt）压头往下一顿。offered 时能点；busy 是有坯在路上，这时不显示名字 */
function Press({ shape, pressedAt, offered, busy, onPress }: { shape: Shape; pressedAt: number | null; offered: boolean; busy: boolean; onPress: () => void }) {
  const head = useRef<THREE.Mesh>(null!);
  const hue = shape === 'tile' ? METAL : TERRA, side = shape === 'tile' ? -0.84 : 0.84;
  const [x, y, z] = PRESS[shape];
  useTick((t) => {
    const push = pressedAt != null && t - pressedAt < SEAT ? 0.19 * Math.sin(Math.PI * (t - pressedAt) / SEAT) : 0;
    head.current.position.y = 1.16 - push;
  });
  return (
    <>
      <group position={[x, 0, z]}>
        <Cube color={SHADOW} at={[0, 0.1, 0]} size={[2.45, 0.032, 1.95]} />
        <Cube color={EDGE} at={[0, 0.32, 0]} size={[2.15, 0.5, 1.65]} />
        <Cube color={hue} at={[0, 0.66, 0]} size={[2, 0.18, 1.55]} />
        <Cube color={QUIET} at={[0, 0.751, 0]} size={[1.2, 0.002, 1]} />
        {[-0.84, 0.84].map((x) => (
          <group key={x}>
            <Cube color={hue} at={[x, 0.93, -0.56]} size={[0.19, 0.36, 0.23]} />
            <Cube color={SHADOW} at={[x, 0.42, 0.829]} size={[0.2, 0.12, 0.026]} />
          </group>
        ))}
        <Clay shape={shape} color={blank(shape)} position={[0, 0.8, -0.59]} scale={0.62} />
        <Cube color={EDGE} at={[side, 0.92, 0.24]} size={[0.19, 0.36, 0.19]} />
        <Cube ref={head} color={hue} at={[side, 1.16, 0.24]} size={[0.29, 0.18, 0.27]} />
      </group>
      {offered && <Target name={NAMES[shape]} position={[x, y + 0.26, z]} width={85} height={58} text={!busy} onPress={onPress} />}
    </>
  );
}

/** 黄铜框只留给现在该看的地方，烧的那一拍放大一圈 */
function Band({ at: [x, y, z], wide }: { at: Vec3; wide: boolean }) {
  const w = 1.25 * (wide ? 1.13 : 1), d = 0.9 * (wide ? 1.13 : 1);
  return (
    <group position={[x, y + 0.035, z]}>
      {[-1, 1].map((s) => (
        <group key={s}>
          <Cube color={BRASS} at={[s * w / 2, 0, 0]} size={[0.068, 0.052, d]} />
          <Cube color={BRASS} at={[0, 0, s * d / 2]} size={[w, 0.052, 0.068]} />
        </group>
      ))}
    </group>
  );
}

/** 烧的那一拍从窑口往上蹿的三粒火星。since 是这件坯压下去的时刻，不是点火的时刻 */
function Sparks({ since }: { since: number }) {
  const group = useRef<THREE.Group>(null!);
  useTick((t) => {
    const cycle = (t - since - LOAD) / (FIRE - LOAD);
    group.current.position.set((cycle - 0.5) * 0.1, cycle * 0.9, 0);
  });
  return (
    <group ref={group}>
      {[-0.43, 0.03, 0.5].map((x, i) => <Cube key={i} color={BRASS} at={[x, 1.05 + i * 0.14, 0.22 - i * 0.2]} size={[0.13, 0.13, 0.13]} />)}
    </group>
  );
}

/** 窑边的炉工。订单装完后他封的那只箱子跟着他的盖子一起颠，所以也放在这里 */
function Stoker({ fire, won, lost }: { fire: boolean; won: boolean; lost: boolean }) {
  const lid = useRef<THREE.Group>(null!), eyes = useRef<THREE.Group>(null!), crate = useRef<THREE.Group>(null); // 箱子赢了才有
  useTick((t, still) => {
    const lift = still ? 0 : fire ? 0.25 : won ? 0.13 + Math.sin(t * 6) * 0.1 : 0;
    lid.current.position.y = lift;
    if (crate.current) crate.current.position.y = lift;
    eyes.current.scale.y = !still && !fire && t % 2.8 > 2.7 ? 0.027 / 0.14 : 1;
  });
  return (
    <>
      <Cube color={METAL} at={[-3.77, 0.98, -2.5]} size={[0.82, 0.71, 0.74]} />
      <group ref={lid}>
        <Cube color={IVORY} at={[-3.77, 1.41, -2.5]} size={[0.56, 0.16, 0.55]} />
        <Cube color={METAL} at={[-3.77, 1.54, -2.5]} size={[0.19, 0.15, 0.19]} />
      </group>
      <group ref={eyes} position={[-3.77, 1.04, -2.12]}>
        {[-0.17, 0.17].map((x) => <Cube key={x} color={EDGE} at={[x, 0, 0]} size={[0.09, 0.14, 0.025]} />)}
      </group>
      <Cube color={lost ? FAULT : BRASS} at={[-3.77, 0.85, -2.12]} size={[0.17, won ? 0.1 : 0.055, 0.025]} />
      {won && (
        <group ref={crate}>
          <Cube color={GLAZE} at={[0, 2.88, -3.24]} size={[1.08, 0.35, 0.22]} />
          <Cube color={BRASS} at={[0, 2.88, -3.11]} size={[0.29, 0.16, 0.045]} />
        </group>
      )}
    </>
  );
}

/** 正在路上的那一件：压实、进窑、烧一拍、落到 to。烧完才上色，不合订单的烧成废品还缩一圈 */
function Flight({ shot: { shape, start, accepted, phase }, to }: { shot: Shot & { phase: Phase }; to: Vec3 }) {
  const piece = useRef<THREE.Group>(null!);
  useTick((t) => piece.current.position.set(...flight(shape, to, t - start)));
  const baked = phase === 'deliver';
  return <Clay ref={piece} shape={shape} color={!baked ? CLAY : accepted ? fired(shape) : FAULT} scale={!baked || accepted ? 1 : 0.68} />;
}

/** 窑口：平时一道暗条，烧的那一拍亮起来、往上蹿火星，输了变红 */
function Firebox({ firedAt, lost }: { firedAt: number | null; lost: boolean }) {
  const fire = firedAt != null;
  return (
    <>
      <Cube color={fire ? BRASS : lost ? FAULT : TERRA} at={[0, 0.35, 1.639]} size={[fire ? 0.6 : 0.25, 0.14, 0.03]} />
      {fire && <Sparks since={firedAt} />}
    </>
  );
}

/** 还没用的陶坯，两块一排码在左边的托盘上 */
const Stock = ({ count }: { count: number }) => Array.from({ length: count }, (_, i) => (
  <Cube key={i} color={IVORY} at={[-3.75 + (i % 2 - 0.5) * 0.49, 0.57, 0.25 + (Math.floor(i / 2) - 0.5) * 0.59]} size={[0.4, 0.22, 0.46]} />
));

/** 提灯只是摆设，没加载出来也照样开工 */
const Lantern = () => (
  <ErrorBoundary fallback={null}>
    <Suspense fallback={null}>
      <Piece src="./assets/voxel-workshop/lantern.glb" size={0.88} position={[3.5, 0.475, -2.75]} />
    </Suspense>
  </ErrorBoundary>
);

// ---------- 场景 ----------

function Scene() {
  const { shift, shot, press } = useKiln();
  const open = shift.status === 'playing', won = shift.status === 'won', lost = shift.status === 'lost';
  const fire = shot?.phase === 'fire';
  const landing = shot?.accepted ? RACK[shift.trays.length] : scrapAt(shift.scraps.length);
  // 黄铜框跟着该看的地方走：等着时是亮起的订单，路上依次是压模、窑、落点
  const focus = !shot ? open && signAt(RACK[shift.trays.length])
    : shot.phase === 'press' ? PRESS[shot.shape] : shot.phase === 'deliver' ? landing : KILN;
  return (
    <Room>
      <Bench />
      <Lantern />
      {(Object.keys(PRESS) as Shape[]).map((shape) => (
        <Press key={shape} shape={shape} pressedAt={shot?.shape === shape ? shot.start : null} offered={open} busy={shot != null} onPress={() => press(shape)} />
      ))}
      <Stock count={shift.stock} />
      {shift.trays.map((shape, i) => <Clay key={i} shape={shape} color={fired(shape)} position={RACK[i]} />)}
      {shift.scraps.map((shape, i) => <Clay key={i} shape={shape} color={FAULT} position={scrapAt(i)} scale={0.68} />)}
      {focus && <Band at={focus} wide={fire} />}
      {shot && <Flight shot={shot} to={landing} />}
      <Stoker fire={fire} won={won} lost={lost} />
      <Firebox firedAt={fire ? shot.start : null} lost={lost} />
      {lost && (
        <>
          <Cube color={FAULT} at={[3.75, 1.14, -0.51]} size={[0.7, 0.2, 0.19]} />
          <Cube color={FAULT} at={[3.75, 1.14, -0.51]} size={[0.2, 0.66, 0.19]} />
        </>
      )}
    </Room>
  );
}

export default {
  id: 'voxel-workshop',
  name: '体素工坊',
  kind: '3D',
  about: '敞顶的陶坯工坊里，台阶轮廓与哑光釉色串起压模、进窑和装箱。',
  title: '小窑开炉',
  hint: '四块陶坯。选与亮起订单同形的压模。',
  win: '订单装箱！',
  goal: ORDER.length,
  tokens: {
    style: 'voxel',
    palette: { sky: '#e4ceaf', surface: '#fff1d8', ink: '#322822', accent: '#215952', "on-accent": '#fff1d8', danger: '#973d31', success: '#27634e', mid: '#a6583c', night: '#483138', ground: '#bd9671' },
    type: { weight: 600, serif: false },
    radii: [4, 6],
    border: 2,
    shadow: '0 4px 0 #75533d',
  },
  css: `
#room { --stage-w: 100cqw; --stage-h: 100cqh; background: var(--ga-sky); }
#identity { inset: clamp(18px, 5cqh, 46px) clamp(14px, 5cqw, 68px) auto; align-items: flex-end; gap: 14px; }
#identity h1 { max-width: min(68%, 12ch); font-size: clamp(30px, 7.5cqw, 70px); line-height: 0.93; }
#score { padding: 4px 8px; font-size: clamp(13px, 2.2cqw, 19px); }
#tools { inset: auto clamp(14px, 5cqw, 68px) clamp(16px, 4cqh, 44px); gap: 8px; }
#tools p { padding: 8px 14px; max-width: 33ch; font-size: clamp(13px, 2.4cqw, 18px); box-shadow: inset 3px 0 var(--ga-accent); }
#restart { font-size: clamp(12px, 2cqw, 17px); flex: 0 0 auto; }
#result { bottom: max(108px, 15cqh); }
#result:not([hidden]) { animation-duration: 120ms; }
.target span { bottom: -0.92em; border-radius: var(--ga-radius-action); font-size: clamp(11px, 1.5cqw, 16px); box-shadow: 0 2px var(--ga-night); }
.ga-hud { border-block-end-width: calc(var(--ga-border) * 2); }
.ga-toast { padding: 14px; }
@container (max-width: 530px) {
  #identity { top: max(24px, 16cqh); }
  #tools { flex-wrap: wrap; }
  #tools p { max-width: 100%; flex: 1 1 100%; }
}
@container (max-height: 400px) and (orientation: landscape) {
  #identity { top: 12px; }
  #identity h1 { font-size: clamp(22px, 7cqh, 38px); }
  #tools { bottom: 10px; }
  #tools p { font-size: 12px; }
  #result { bottom: 65px; }
}
`,
  Scene,
} satisfies Pack;
