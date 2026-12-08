/** @jsxImportSource qi3d/dom */
// 页面上的三样控件，各自只读写 store 里和自己有关的那一项。
import { Button, Stat, Swatch } from '../ui.tsx';
import { PALETTE, useBuild } from './store.ts';

export function Palette() {
  const color = useBuild((s) => s.color), pick = useBuild((s) => s.pick);
  return PALETTE.map((c) => <Swatch key={c} color={c} pressed={c === color} onPress={() => pick(c)} />);
}

export function Count() {
  return <Stat>{useBuild((s) => s.blocks.length)} 块</Stat>;
}

export function Clear() {
  return <Button onPress={useBuild((s) => s.clear)}>清空</Button>;
}
