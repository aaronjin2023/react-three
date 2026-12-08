// 报馆院子的零件：立着的纸片、盒式折的屋、一站（屋 + 招牌 + 四块状态牌）、稿车。
// 各管一件事，只认属性，悬停这类状态自己记；不知道流程怎么走，也不知道 store。纸、折页来自 qi3d/paper，画法在 prints.ts。
import { createContext, useContext, useFrame, useMemo, useRef, useState } from 'qi3d';
import { useCursor } from 'qi3d/kit';
import { BoxFold, Card, Cross, Popup, Puffs, bbox, rng, usePrint } from 'qi3d/paper';
import type { Piece, Printed } from 'qi3d/paper';
import type { EventHandlers, QiNode } from 'qi3d';
import type { Group } from 'three';
import type { Plan } from './plan.ts';
import { K, cartPieces, chimney, dimsOf, housePaints, LOOKS, signboard } from './prints.ts';

export type StationMode = 'auto' | 'gate' | 'skip';
export type StationState = 'pending' | 'next' | 'active' | 'waiting' | 'done' | 'skipped';
export type YardStation = {
  id: string; name: string;
  /** 哪一行当，决定屋的样子和门口摆什么：mail / proof / type / desk / press / bind / stand，别的是一座普通的屋 */
  kind: string;
  /** auto 做完自己往下走 / gate 做完等放行（立路障）/ skip 这一轮不停靠（屋折平） */
  mode: StationMode;
  state: StationState;
};

export const WIND: [number, number] = [0.95, 0.3];
const SMOKE = ['#d9d6cc', '#c4c1b6'];

// ---------- 整页纸怎么立起来 ----------
type Rise = 'flat' | 'rising' | 'up';
export const RiseContext = createContext<Rise>('up');

/** 先平着；过 wait 秒开始立，按远近错开；再过 span 秒算立好了，之后说开就开 */
export function useRise(wait = 0.4, span = 3.2): Rise {
  const [rise, setRise] = useState<Rise>('flat');
  const t = useRef(0);
  useFrame((_, dt) => {
    if (rise === 'up') return;
    t.current += dt;
    if (t.current > wait + span) setRise('up');
    else if (t.current > wait && rise === 'flat') setRise('rising');
  });
  return rise;
}

/** 一件东西在这页纸里什么时候立：open 是它自己该不该立着。立起来的那一阵，前面的先立，后面的跟上 */
function useTurn(x: number, z: number, open = true) {
  const rise = useContext(RiseContext);
  // 每件东西自己的一点随机：先后差一点，朝向偏一点，立好以后往后仰一点。从位置算出来，重画也不会变
  const j = useMemo(() => { const r = rng(Math.abs(Math.round(x * 131 + z * 71)) * 13 + 5); return { order: r() * 0.4, late: r() * 0.035, turn: r(), lean: r() }; }, [x, z]);
  return { open: rise !== 'flat' && open, delay: rise === 'rising' ? 0.1 + ((21 - z) / 5 + j.order) * 0.09 + j.late : 0, ...j };
}

// ---------- 立着的东西 ----------
type StandeeProps = {
  piece: Piece; x: number; z: number; scale?: number; sway?: number;
  /** 十字插（树、路障）：两片交叉，从哪边看都有厚度 */
  cross?: boolean;
  /** 共用的印刷 */
  print?: Printed | null;
  open?: boolean;
  /** 躺平以后藏起来（状态牌：平躺的纸片也看得见） */
  hide?: boolean;
};

/** 一件接在折页上的东西。朝着镜头，偏一点角度：单卡偏 ±14° 以内，十字插偏 24° 上下，两片都看得见 */
export function Standee({ piece, x, z, scale = 1, sway = 0, cross = false, print, open, hide }: StandeeProps) {
  const [outline, paint] = piece, turn = useTurn(x, z, open);
  const height = useMemo(() => bbox(outline).h * scale, [outline, scale]);
  const side = turn.turn < 0.5 ? -1 : 1, k = Math.abs(turn.turn * 2 - 1);
  const angle = cross ? side * (16 + 16 * k) : side * 14 * k;
  const soft = z < -17 || z > 11; // 这么远、这么近的反正被镜头虚掉，印粗一点
  return (
    <Popup x={x} z={z} turn={angle * Math.PI / 180} rest={(turn.lean - 0.5) * 0.07} sway={sway} height={height} hide={hide} open={turn.open} delay={turn.delay}>
      {cross
        ? <Cross outline={outline} paint={paint} print={print} scale={scale} soft={soft} />
        : <Card outline={outline} paint={paint} print={print} scale={scale} soft={soft} />}
    </Popup>
  );
}

type HouseProps = EventHandlers & { kind: string; x: number; z: number; yaw: number; seed: number; open?: boolean; children?: QiNode };

/** 一座盒式折的屋。children 立在屋脊上（招牌、烟囱） */
export function House({ kind, x, z, yaw, seed, open, children, ...events }: HouseProps) {
  const dims = dimsOf(kind), turn = useTurn(x, z, open);
  const paints = useMemo(() => housePaints(LOOKS[kind] ?? LOOKS.town), [kind]);
  return (
    <Popup {...events} x={x} z={z} yaw={yaw} height={dims.wallH + dims.roofH} open={turn.open} delay={turn.delay}>
      <BoxFold {...dims} paints={paints} seed={seed}>{children}</BoxFold>
    </Popup>
  );
}

// 立在屋脊上的卡：两面都看得见，剪口细一点，印得细一点
const RIDGE = { edge: 0.06, ppu: 48, back: 'mirror' } as const;

/** 印刷间的烟囱，冒着烟 */
function Chimney({ x }: { x: number }) {
  const [outline, paint] = useMemo(chimney, []);
  return (
    <group position-x={x}>
      <Card outline={outline} paint={paint} {...RIDGE} seed={340} />
      <group position={[0, 2.1, 0]}><Puffs count={2} life={2.6} rise={0.32} size={[0.16, 0.3]} colors={SMOKE} wind={WIND} /></group>
    </group>
  );
}

export type Marks = Record<'flag' | 'tick' | 'gate' | 'pin', { piece: Piece; print: Printed | null }>;

/** 四种状态牌各印一张，每一站共用 */
export function useMarks(): Marks {
  const pieces = useMemo(() => ({ flag: K.flag(), tick: K.tick(), gate: K.gate(), pin: K.pin() }), []);
  return {
    flag: { piece: pieces.flag, print: usePrint(...pieces.flag) },
    tick: { piece: pieces.tick, print: usePrint(...pieces.tick) },
    gate: { piece: pieces.gate, print: usePrint(...pieces.gate, { back: 'mirror' }) },
    pin: { piece: pieces.pin, print: usePrint(...pieces.pin) },
  };
}

type StationProps = {
  station: YardStation; index: number; plan: Plan; marks: Marks; selected: boolean;
  /** 点了这座屋：给它的 id；再点一次选中的：null */
  onSelect?(id: string | null): void;
};

/**
 * 一站：屋、屋脊上的招牌，和四块状态牌。状态就是纸的开合：
 * 开工旗立起来，完成戳立起来，放行了路障倒下，跳过的那座屋整个折平，选中的门口立一面签。
 */
export function Station({ station, index, plan, marks, selected, onSelect }: StationProps) {
  const { id, name, kind, mode, state } = station;
  const spot = plan.spots[index], stop = plan.at(plan.stops[index]), after = plan.at(plan.stops[index] + 3.5);
  const sign = useMemo(() => signboard(index + 1, name), [index, name]);
  const yaw = useMemo(() => (rng(index * 97 + 3)() - 0.5) * 0.12, [index]); // 手摆的屋没有一座是正的
  const [hover, setHover] = useState(false);
  useCursor(hover);
  const on = mode !== 'skip', corner = spot.x + dimsOf(kind).w / 2 + 0.7;
  return (
    <>
      <House
        kind={kind} x={spot.x} z={spot.z} yaw={yaw} seed={100 + index * 7} open={on}
        onClick={(e) => { e.stopPropagation(); onSelect?.(selected ? null : id); }}
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); }}
        onPointerOut={() => setHover(false)}
      >
        <Card outline={sign[0]} paint={sign[1]} {...RIDGE} seed={300 + index} />
        {kind === 'press' && <Chimney x={-2.5} />}
      </House>
      {/* 开工旗和完成戳在同一个屋角：两样不会同时立着，也不会叠到对面那排的招牌上 */}
      <Standee {...marks.flag} x={corner} z={spot.z + 0.5} sway={0.5} hide open={on && (state === 'active' || state === 'waiting')} />
      <Standee {...marks.tick} x={corner} z={spot.z + 0.9} hide open={on && state === 'done'} />
      <Standee {...marks.gate} x={after.x} z={after.z} cross hide open={mode === 'gate' && state !== 'done'} />
      <Standee {...marks.pin} x={stop.x - 2.6 * spot.dir} z={stop.z - 1.9} hide open={selected} />
    </>
  );
}

// ---------- 稿车 ----------
// 稿车的卡：比立着的东西薄，两面都印，没有折线，也不压暗底边
const CART = { thickness: 0.06, edge: 0.05, ppu: 56, back: 'mirror', folds: [], contact: 0 } as const;
const BED = 0.5; // 车厢底离地：轮子露出半个
const ease = (k: number) => k * k * (3 - 2 * k);
const QUARTER = Math.PI / 2;

/** 十来张卡拼的小模型。沿路摆在 from 到 to 之间，车头朝着走的方向，车轮跟着转 */
export function Cart({ plan, from, to, progress }: { plan: Plan; from: number; to: number; progress?: () => number }) {
  const cart = useRef<Group>(), front = useRef<Group>(), rear = useRef<Group>();
  const P = useMemo(cartPieces, []);
  const sides = useMemo(() => ({ long: P.loadSide(1.5), short: P.loadSide(0.94) }), [P]);
  const m = useMemo(() => ({ s: plan.stopAt(from), dir: 1, yaw: 0 }), []);
  useFrame((_, dt) => {
    const a = plan.stopAt(from), b = plan.stopAt(to), ideal = a + (b - a) * ease(progress?.() ?? 0), before = m.s;
    m.s += (ideal - m.s) * (1 - Math.exp(-dt * 8)); // 追着应该在的位置走：重置、打回都是顺着路滑回去，不会跳
    if (Math.abs(ideal - m.s) > 0.05) m.dir = Math.sign(ideal - m.s);
    const p = plan.at(m.s), want = Math.atan2(-p.tz * m.dir, p.tx * m.dir);
    m.yaw += Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw)) * (1 - Math.exp(-dt * 7));
    cart.current!.position.set(p.x, 0, p.z);
    cart.current!.rotation.y = m.yaw;
    for (const wheel of [front, rear]) wheel.current!.rotation.z -= (m.s - before) * m.dir / 0.56;
  });
  const top = BED + 0.93;
  return (
    <group ref={cart}>
      <Card {...CART} outline={P.side[0]} paint={P.side[1]} seed={401} position={[0, BED, 0.65]} />
      <Card {...CART} outline={P.side[0]} paint={P.side[1]} seed={402} position={[0, BED, -0.65]} />
      <Card {...CART} outline={P.end[0]} paint={P.end[1]} seed={403} position={[1.25, BED, 0]} rotation-y={QUARTER} />
      <Card {...CART} outline={P.end[0]} paint={P.end[1]} seed={404} position={[-1.25, BED, 0]} rotation-y={-QUARTER} />
      <Card {...CART} outline={P.deck[0]} paint={P.deck[1]} seed={405} position={[0, BED + 0.9, 0.65]} rotation-x={-QUARTER} />
      {/* 车上那摞报：四面和一个顶 */}
      <Card {...CART} outline={sides.long[0]} paint={sides.long[1]} seed={406} position={[0.2, top, 0.47]} />
      <Card {...CART} outline={sides.long[0]} paint={sides.long[1]} seed={407} position={[0.2, top, -0.47]} rotation-y={Math.PI} />
      <Card {...CART} outline={sides.short[0]} paint={sides.short[1]} seed={408} position={[0.95, top, 0]} rotation-y={QUARTER} />
      <Card {...CART} outline={sides.short[0]} paint={sides.short[1]} seed={409} position={[-0.55, top, 0]} rotation-y={-QUARTER} />
      <Card {...CART} outline={P.loadTop[0]} paint={P.loadTop[1]} seed={410} position={[0.2, top + 0.72, 0.47]} rotation-x={-QUARTER} />
      <Card {...CART} outline={P.pennant[0]} paint={P.pennant[1]} seed={411} position={[-0.95, BED + 0.9, 0]} />
      <Card {...CART} outline={P.pennant[0]} paint={P.pennant[1]} seed={412} position={[-0.95, BED + 0.9, 0]} rotation-y={QUARTER} />
      <group ref={front} position={[0.1, 0.56, 0.78]}><Card {...CART} outline={P.wheel[0]} paint={P.wheel[1]} seed={413} position-y={-0.56} /></group>
      <group ref={rear} position={[0.1, 0.56, -0.78]}><Card {...CART} outline={P.wheel[0]} paint={P.wheel[1]} seed={414} position-y={-0.56} /></group>
    </group>
  );
}
