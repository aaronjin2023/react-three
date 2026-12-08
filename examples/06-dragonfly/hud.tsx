/** @jsxImportSource qi3d/dom */
// 页面上的控件，各自只读写 store 里和自己有关的那一项。
import { Button, Slider, Stat, Toggle } from '../ui.tsx';
import { useRig } from './store.ts';

const percent = (explode: number) => Math.round(explode * 100);

/** 拆解 / 聚合 */
export function Switch() {
  const apart = useRig((s) => s.target > 0.5);
  return <Button class="primary" onPress={useRig((s) => s.toggle)}>{apart ? '聚合' : '拆解'}</Button>;
}

/** 拆到几成，可以直接拖 */
export function Amount() {
  const setExplode = useRig((s) => s.setExplode);
  return <Slider value={useRig((s) => percent(s.explode))} max={100} label="分离程度" onChange={(value) => setExplode(value / 100)} />;
}

export function FlapToggle() {
  return <Toggle pressed={useRig((s) => s.flap)} onPress={useRig((s) => s.toggleFlap)}>振翅</Toggle>;
}

export function TurnToggle() {
  return <Toggle pressed={useRig((s) => s.turn)} onPress={useRig((s) => s.toggleTurn)}>环绕</Toggle>;
}

export function Readout() {
  return <Stat>{useRig((s) => s.parts)} 个零件 · 分离 {useRig((s) => percent(s.explode))}%</Stat>;
}
