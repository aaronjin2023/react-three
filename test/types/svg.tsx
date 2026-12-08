/** @jsxImportSource qi3d/svg */
// qi3d/svg 和 qi3d/svg/kit 类型声明的自查：这个文件只做类型检查（npm run typecheck），不运行。
import { gsap } from 'gsap';
import { createRoot, createStore, useRef, useState } from 'qi3d/svg';
import { Draw, Motion, useGsap, useHover, useMotion } from 'qi3d/svg/kit';

const useDeck = createStore<{ top: string }>(() => ({ top: 'a' }));

function Dot({ id, x }: { id: string; x: number }) {
  const ref = useRef<SVGCircleElement>(null!);
  const [on, setOn] = useState(false);
  const top: string = useDeck((s) => s.top);
  useGsap((context) => {
    gsap.to(ref.current, { attr: { r: on ? 30 : 20 } });
    return () => void context.data.length;
  }, [on]);
  return (
    <circle
      ref={ref} cx={x} cy={50} r={20} stroke-width={2} tabindex={0} aria-pressed={on}
      style={{ cursor: 'pointer', '--tone': top === id ? 1 : 0 }}
      onClick={(e) => { const el: SVGCircleElement = e.currentTarget; setOn(!on); void el; }}
      onKeyDown={(e) => e.key === 'Enter' && setOn(!on)}
    />
  );
}

function Card({ open }: { open: boolean }) {
  const [hot, hover] = useHover();
  const badge = useRef<SVGRectElement>(null);
  useMotion(badge, { attr: { width: open ? 40 : 10 } }, { duration: 0.2, initial: { attr: { width: 0 } } });
  return (
    <Motion x={open ? 120 : 0} rotation={open ? 8 : 0} scale={hot ? 1.1 : 1} initial={{ opacity: 0 }} duration={0.4} ease="back.out(2)"
      class="card" tabindex={0} onKeyDown={(e) => e.key === 'Enter'} {...hover}>
      <rect ref={badge} height={10} />
      <Draw tag="circle" r={20} progress={open ? 1 : 0} initial={0} stroke="#000" />
      <Draw d="M0 0 L10 10" />
    </Motion>
  );
}

createRoot(document.body).render(
  <svg viewBox={[0, 0, 200, 100]}>
    <title>两个点</title>
    <Dot key="a" id="a" x={50} />
    <Dot key="b" id="b" x={150} />
    <Card open />
    <text x={100} y={95}>共 {2} 个</text>
  </svg>,
);

// @ts-expect-error SVG 入口里没有 three 的标签
const wrong = <mesh />;
// @ts-expect-error 事件参数带类型：MouseEvent 上没有 key
const typed = <rect onClick={(e) => e.key} />;
// @ts-expect-error 目标是数，不是字符串
const pose = <Motion x="120" />;
// @ts-expect-error 位置归 Motion 管，不能再写 transform
const twice = <Motion x={1} transform="translate(1 2)" />;
// @ts-expect-error Draw 只认能描边的图形
const shape = <Draw tag="g" />;
void wrong; void typed; void pose; void twice; void shape;
