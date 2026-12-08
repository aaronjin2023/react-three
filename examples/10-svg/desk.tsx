/** @jsxImportSource qi3d/svg */
// 桌面：照 data.ts 的内容和 store 里的顺序，把一张张 <Paper> 摆出来。SVG 里谁写在后面谁盖在上面，翻到最上面只是把数组换个顺序。
import { useEffect, useMemo } from 'qi3d/svg';
import { CARDS } from './data.ts';
import { HEIGHT, WIDTH, scatter } from './layout.ts';
import { Paper, PaperStyle } from './parts.tsx';
import { useTable } from './store.ts';

export function Desk() {
  const order = useTable((s) => s.order), deals = useTable((s) => s.deals);
  const raise = useTable((s) => s.raise), deal = useTable((s) => s.deal);
  const spots = useMemo(() => scatter(CARDS.length, deals), [deals]);
  useEffect(() => { deal(); }, []); // 先在中间叠好画出来，再发开
  return (
    <svg viewBox={[0, 0, WIDTH, HEIGHT]} role="group" aria-label="七张纸片">
      <PaperStyle />
      {order.map((id, index) => (
        <Paper key={id} card={CARDS[id]} no={id + 1} spot={spots[id]} index={index} top={index === order.length - 1} onRaise={() => raise(id)} />
      ))}
    </svg>
  );
}
