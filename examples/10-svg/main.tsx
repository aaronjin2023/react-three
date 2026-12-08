/** @jsxImportSource qi3d/svg */
// 叠纸：七张纸片散在桌上，点哪张哪张翻到最上面。
// 状态只有两样：纸片从下到上的顺序、这是第几次发牌。画面是它们的函数；怎么动过去交给 GSAP。
import { gsap } from 'gsap';
import { createRoot, createStore, useGsap, useMemo, useRef, useState } from 'qi3d/svg';
import type { Ref } from 'qi3d/svg';

// 每张写一样 3D 和 SVG 两边共用的东西
const CARDS = [
  { name: '组件', note: '函数进 · 元素出', tint: '#e5482d', ink: '#fff6ec' },
  { name: '状态', note: 'useState', tint: '#f2c66d', ink: '#15171a' },
  { name: '副作用', note: 'useEffect', tint: '#15171a', ink: '#f2efe8' },
  { name: '上下文', note: 'createContext', tint: '#8fb4ff', ink: '#15171a' },
  { name: 'store', note: 'createStore', tint: '#fbf9f3', ink: '#15171a' },
  { name: 'key', note: '换顺序不重建', tint: '#8fc06a', ink: '#15171a' },
  { name: '等待', note: 'Suspense', tint: '#ef8a70', ink: '#15171a' },
];
type Card = (typeof CARDS)[number];
type Spot = { x: number; y: number; rotation: number };
type Table = { order: number[]; deals: number; raise(card: number): void; deal(): void };

const W = 1200, H = 760, CARD_W = 184, CARD_H = 248;
const PILE: Spot = { x: W / 2, y: H / 2 + 30, rotation: 0 };
const RING_R = 46, RING = Math.ceil(2 * Math.PI * RING_R);
// 系统设了"减少动态效果"就不做过渡，直接到位
const T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;

const useTable = createStore<Table>((set) => ({
  order: CARDS.map((_, i) => i), // 从下到上
  deals: 0, // 0：还没发，全叠在桌子中间
  raise: (card) => set((s) => (s.order.at(-1) === card ? s : { order: [...s.order.filter((c) => c !== card), card] })),
  deal: () => set((s) => ({ deals: s.deals + 1 })),
}));

// 同样的 (第几次发牌, 第几个数) 总是同一个 0..1：摆法能重现，重渲染不会乱跳
function rand(deal: number, n: number) {
  let t = (Math.imul(deal, 0x9e3779b1) + Math.imul(n + 1, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** 这一次发牌每张纸片落在哪：横着排开一道弧，谁占哪一格、偏多少都跟着 deal 变 */
function layout(deal: number): Spot[] {
  if (!deal) return CARDS.map(() => PILE);
  const slotOf = CARDS.map((_, i) => i).sort((a, b) => rand(deal, a) - rand(deal, b));
  const spots: Spot[] = [];
  slotOf.forEach((card, slot) => {
    const k = slot - (CARDS.length - 1) / 2, jitter = (n: number) => rand(deal, 10 * n + slot) - 0.5;
    spots[card] = { x: W / 2 + k * 148 + jitter(1) * 44, y: PILE.y + Math.abs(k) * 12 + jitter(2) * 96, rotation: k * 4.5 + jitter(3) * 16 };
  });
  return spots;
}

/** 纸片的动作都是"状态 → 目标"：位置跟着 spot 走，悬停抬一点，成了最上面那张就弹一下、描一圈 */
function useCardMotion(card: Ref<SVGGElement>, ring: Ref<SVGCircleElement>, { spot, index, top, hot }: { spot: Spot; index: number; top: boolean; hot: boolean }) {
  const scale = hot ? 1.05 : 1;
  useGsap(() => {
    gsap.to(card.current, { ...spot, duration: 0.8 * T, delay: index * 0.06 * T, ease: 'power3.out', overwrite: 'auto' });
  }, [spot.x, spot.y, spot.rotation]);
  useGsap(() => {
    gsap.to(card.current, { scale, duration: 0.25 * T, ease: 'power2.out', overwrite: 'auto' });
  }, [hot]);
  useGsap(() => {
    gsap.to(ring.current, { attr: { 'stroke-dashoffset': top ? 0 : RING }, duration: 0.6 * T, ease: 'power2.inOut', overwrite: 'auto' });
    if (top) gsap.fromTo(card.current, { scale: 1.12 }, { scale, duration: 0.5 * T, ease: 'back.out(2.4)', overwrite: 'auto' });
  }, [top]);
}

function Sheet({ card, no }: { card: Card; no: number }) {
  return (
    <>
      <rect class="shade" x={-CARD_W / 2 + 5} y={-CARD_H / 2 + 8} width={CARD_W} height={CARD_H} rx={8} />
      <rect class="sheet" x={-CARD_W / 2} y={-CARD_H / 2} width={CARD_W} height={CARD_H} rx={8} fill={card.tint} />
      <text class="no" y={-22} fill={card.ink}>{String(no).padStart(2, '0')}</text>
      <text class="name" y={62} fill={card.ink}>{card.name}</text>
      <text class="note" y={90} fill={card.ink}>{card.note}</text>
    </>
  );
}

function PaperCard({ id, spot, index, top }: { id: number; spot: Spot; index: number; top: boolean }) {
  const card = CARDS[id];
  const ref = useRef<SVGGElement>(null!), ring = useRef<SVGCircleElement>(null!);
  const [hot, setHot] = useState(false);
  const raise = useTable((s) => s.raise);
  useCardMotion(ref, ring, { spot, index, top, hot });
  return (
    <g
      ref={ref} class="card" transform={`translate(${PILE.x} ${PILE.y})`} // 只是起点；之后 transform 归 GSAP 管
      tabindex={0} role="button" aria-label={`${card.name}，翻到最上面`} aria-pressed={top}
      onClick={() => raise(id)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        raise(id);
      }}
      onPointerEnter={() => setHot(true)}
      onPointerLeave={() => setHot(false)}
    >
      <Sheet card={card} no={id + 1} />
      <circle ref={ring} class="ring" cy={-42} r={RING_R} stroke={card.ink} stroke-dasharray={RING} stroke-dashoffset={RING} transform="rotate(-90 0 -42)" />
    </g>
  );
}

function Desk() {
  const order = useTable((s) => s.order), deals = useTable((s) => s.deals);
  const spots = useMemo(() => layout(deals), [deals]);
  return (
    <svg viewBox={[0, 0, W, H]} role="group" aria-label="七张纸片">
      {order.map((id, index) => <PaperCard key={id} id={id} spot={spots[id]} index={index} top={index === order.length - 1} />)}
    </svg>
  );
}

createRoot(document.getElementById('stage')!).render(<Desk />);
useTable.getState().deal(); // 先在中间叠好画出来，再发开

// 页面按钮 ↔ store
document.getElementById('deal')!.addEventListener('click', useTable.getState().deal);
const sync = (s: Table) => { document.getElementById('top')!.textContent = `最上面：${CARDS[s.order.at(-1)!].name}`; };
useTable.subscribe(sync);
sync(useTable.getState());

Object.assign(window, { __desk: Object.assign(useTable, { gsap }) }); // 调试、自测用
