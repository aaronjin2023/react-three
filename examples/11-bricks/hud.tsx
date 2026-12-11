/** @jsxImportSource qi3d/dom */
// 页面上的几样控件，各自只读写 store 里和自己有关的那一项。
import { Button, Slider, Stat, Toggle } from '../ui.tsx';
import { TOTAL, useTable } from './store.ts';

/** 拖到哪搭到哪：往右，新的块接着落；往左，多的拿走 */
export function Progress() {
  return <Slider value={useTable((s) => s.built)} max={TOTAL} label="搭到第几块" onChange={useTable((s) => s.build)} />;
}

export function Count() {
  return <Stat>{useTable((s) => s.built)} / {TOTAL} 块</Stat>;
}

export function Step() {
  const build = useTable((s) => s.build);
  // 点的那一刻再读现在是第几块：连点两下，第二下不能还按上一次画面里的数算
  return <Button disabled={useTable.is('built', TOTAL)} onPress={() => build(useTable.getState().built + 1)}>加一块</Button>;
}

export function Finish() {
  const build = useTable((s) => s.build);
  return <Button disabled={useTable.is('built', TOTAL)} onPress={() => build(TOTAL)}>搭完</Button>;
}

export function Clear() {
  const build = useTable((s) => s.build);
  return <Button disabled={useTable.is('built', 0)} onPress={() => build(0)}>拆掉</Button>;
}

export function Sound() {
  return <Toggle pressed={useTable((s) => s.sound)} onPress={useTable((s) => s.toggleSound)}>咔哒声</Toggle>;
}
