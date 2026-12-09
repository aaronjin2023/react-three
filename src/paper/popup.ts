// 折页：纸模里会动的只有它。东西接在纸面上的一条折线上，立起来、躺下去，都是绕这条线转。
import { h } from '../element.ts';
import type { Group } from 'three';
import type { NodeProps } from '../elements.ts';
import { createContext, useContext, useEffect, useMemo, useRef } from '../hooks.ts';
import { useFrame } from '../three-hooks.ts';
import type { QiNode, Ref } from '../types.ts';
import { FlapSpring, windSway } from './motion.ts';
import { usePaper } from './stage.ts';

type FoldFn = (p: number) => void;
interface Fold { follow(ref: Ref<FoldFn>): () => void }
const FoldContext = createContext<Fold | null>(null);
const FLAT = -Math.PI / 2 + 0.01; // 平躺：往后倒在纸面上，留一丝角度免得和纸面抢深度

/**
 * 跟着所在折页的开合走：fn(p)，p 从 0（平躺）到 1（立好），过冲的时候略大于 1。
 * 十字插的另一片、小屋的山墙和屋顶就是靠它跟着转的。不在折页里的话，当它一直立着。
 */
export function useFold(fn: FoldFn): void {
  const fold = useContext(FoldContext);
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => fold?.follow(ref), [fold]);
  useEffect(() => { if (!fold) ref.current(1); });
}

/**
 * 一张折页。open 说它该立着还是躺着，中间的过程是纸自己的：立起来快，过冲，颤两下；合上软，落地一小拍。
 *   <Popup x={3} z={-2} open={show} delay={0.3}> <Card … /> </Popup>
 * 出场时是躺着的；open 为真就在 delay 秒后立起来。
 * yaw：绕竖轴转多少（弧度）。不给就朝着镜头，再偏 turn 这么多（单卡给一点随机的偏角才不呆板；十字插偏 24° 上下，两片都看得见）。
 * height：这件东西多高，越大的纸翻得越慢、越甩。rest：立好以后往后仰多少（弧度），手摆的东西没有一件是笔直的。
 * sway：风里晃多少（0–1），树给 0.5 上下，墙给 0。hide：躺平以后藏起来（状态牌这类平时不该看见的）。
 */
export type PopupProps = Omit<NodeProps<typeof Group>, 'args' | 'scale'> & {
  x?: number; z?: number; y?: number;
  /** 绕竖轴转多少（弧度）；不给就朝着镜头，再偏 turn */
  yaw?: number; turn?: number;
  open?: boolean; delay?: number;
  /** 这件东西多高：越大的纸翻得越慢 */
  height?: number;
  /** 立好以后往后仰多少（弧度） */
  rest?: number;
  /** 风里晃多少（0–1） */
  sway?: number;
  /** 躺平以后藏起来 */
  hide?: boolean;
  children?: QiNode;
};
export function Popup({ x = 0, z = 0, y, yaw, turn = 0, open = true, delay = 0, height = 3, rest = 0, sway = 0, hide = false, children, ...props }: PopupProps) {
  const paper = usePaper();
  const group = useRef<Group>(null!), pivot = useRef<Group>(null!);
  const size = Math.min(1, height / 12);
  const m = useMemo(() => ({ spring: new FlapSpring({ p: 0, size }), want: 0, wait: 0, pending: false, shown: null as number | null, facing: undefined as number | string | undefined, followers: new Set<Ref<FoldFn>>(), key: paper.seed() }), []);
  const fold = useMemo<Fold>(() => ({
    follow(ref) {
      m.followers.add(ref);
      ref.current(m.spring.p);
      return () => m.followers.delete(ref);
    },
  }), []);

  useEffect(() => {
    m.want = open ? 1 : 0;
    m.wait = delay;
    m.pending = true;
  }, [open]);

  useFrame((state, dt) => {
    // 没给 yaw 就朝着镜头：位置或偏角变了才重新量，镜头之后再动它也不跟着转
    const facing = yaw ?? `${x},${z},${turn}`;
    if (facing !== m.facing) {
      m.facing = facing;
      group.current.rotation.y = yaw ?? Math.atan2(state.camera.position.x - x, state.camera.position.z - z) + turn;
    }
    if (m.pending && (m.wait -= dt) <= 0) {
      m.pending = false;
      m.spring.set(m.want);
      if (!m.spring.atRest) paper.flap(group.current, { size, up: m.want === 1, key: m.key });
    }
    const still = m.spring.atRest && !m.pending;
    if (still && !sway && m.shown === m.spring.p) return; // 立稳了、没有风：这一帧没事可做
    const p = m.spring.step(dt);
    const wind = sway ? windSway(state.clock.elapsedTime, x, z, { amp: 1.6 * sway, heroHeight: paper.heroHeight }) : 0;
    pivot.current.rotation.x = FLAT + (rest - FLAT) * p - wind * Math.min(1, Math.max(0, p));
    if (p !== m.shown) for (const f of m.followers) f.current(p);
    m.shown = p;
    if (hide) group.current.visible = m.want === 1 || p > 0.02; // 要立的（哪怕还在等）和没躺平的看得见
  });

  // 折线贴着纸面，越靠前的高一丝：都躺平的时候，前面的压在后面的上面
  return h('group', { ...props, ref: group, position: [x, y ?? Math.max(0.01, 0.05 + z * 0.0006), z], visible: !hide },
    h('group', { ref: pivot, 'rotation-x': FLAT },
      h(FoldContext.Provider, { value: fold }, children)));
}
