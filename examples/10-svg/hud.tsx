/** @jsxImportSource qi3d/dom */
// 底下工具条上的两样：最上面是哪张、重新发牌。都从 store 里读写，和桌面共用。
import { Button } from '../ui.tsx';
import { CARDS } from './data.ts';
import { useTable } from './store.ts';

export function TopCard() {
  const top = useTable((s) => s.order.at(-1)!);
  return <span class="stat" aria-live="polite">最上面：{CARDS[top].name}</span>;
}

export function DealButton() {
  return <Button onPress={useTable((s) => s.deal)}>重新发牌</Button>;
}
