/** @jsxImportSource qi3d/svg */
// qi3d/svg 类型声明的自查：这个文件只做类型检查（npm run typecheck），不运行。
import { gsap } from 'gsap';
import { createRoot, createStore, useGsap, useRef, useState } from 'qi3d/svg';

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

createRoot(document.body).render(
  <svg viewBox={[0, 0, 200, 100]}>
    <title>两个点</title>
    <Dot key="a" id="a" x={50} />
    <Dot key="b" id="b" x={150} />
    <text x={100} y={95}>共 {2} 个</text>
  </svg>,
);

// @ts-expect-error SVG 入口里没有 three 的标签
const wrong = <mesh />;
// @ts-expect-error 事件参数带类型：MouseEvent 上没有 key
const typed = <rect onClick={(e) => e.key} />;
void wrong; void typed;
