/** @jsxImportSource qi3d/svg */
// 纸片这一样零件：只认属性，悬停是它自己的状态；除了 qi3d/svg 和它的 kit 什么都不依赖，能整个搬走用。
import { Draw, Motion, useHover } from 'qi3d/svg/kit';
import type { Card } from './data.ts';
import { CARD_H, CARD_W, RING_R } from './layout.ts';
import type { Spot } from './layout.ts';

// 样式跟着零件走：在放纸片的 <svg> 里摆一个 <PaperStyle />，不指望页面提供什么；字体跟页面的
const CSS = `
.paper { cursor: pointer; outline: none; }
.paper .shade { fill: #15171a; opacity: 0.16; }
.paper .sheet { stroke: rgba(21, 23, 26, 0.1); stroke-width: 1; }
.paper:focus-visible .sheet { stroke: #15171a; stroke-width: 5; }
.paper .ring { fill: none; stroke-width: 3; stroke-linecap: round; }
.paper text { text-anchor: middle; pointer-events: none; user-select: none; -webkit-user-select: none; }
.paper .no { font-weight: 800; font-size: 58px; letter-spacing: -0.02em; }
.paper .name { font-weight: 800; font-size: 30px; }
.paper .note { font: 500 12.5px ui-monospace, "SF Mono", Menlo, Consolas, monospace; opacity: 0.72; }
`;
export const PaperStyle = () => <style>{CSS}</style>;

/** 一张纸的正面：底色、编号、名字、一行小字 */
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

export interface PaperProps {
  card: Card;
  /** 印在纸上的编号 */
  no: number;
  /** 落在哪；变了就挪过去 */
  spot: Spot;
  /** 第几个出场：一张接一张，靠后的晚一点动 */
  index?: number;
  /** 是不是最上面那张：抬起来一点，画上一圈 */
  top?: boolean;
  /** 点了它（或在它上面按了回车、空格） */
  onRaise?(): void;
}

export function Paper({ card, no, spot, index = 0, top = false, onRaise }: PaperProps) {
  const [hot, hover] = useHover();
  // 两层 Motion 两种节奏：外层管落在哪（慢，一张接一张），里层管抬起多少（快，带回弹）
  return (
    <Motion
      class="paper" {...spot} duration={0.8} delay={index * 0.06} ease="power3.out"
      tabindex={0} role="button" aria-label={`${card.name}，翻到最上面`} aria-pressed={top}
      onClick={onRaise}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onRaise?.();
      }}
      {...hover}
    >
      <Motion scale={hot ? 1.09 : top ? 1.06 : 1} duration={0.45} ease="back.out(4)">
        <Sheet card={card} no={no} />
        <Draw tag="circle" class="ring" progress={top ? 1 : 0} initial={0} duration={0.6} ease="power2.inOut" cy={-42} r={RING_R} stroke={card.ink} transform="rotate(-90 0 -42)" />
      </Motion>
    </Motion>
  );
}
