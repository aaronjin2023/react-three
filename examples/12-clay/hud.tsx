/** @jsxImportSource qi3d/dom */
// 页面上的两样控件，各自只读写 store 里和自己有关的那一项。
import { Choice, Toggle } from '../ui.tsx';
import { useGarden } from './store.ts';
import type { Pace } from './store.ts';

const PACES: { value: Pace; label: string }[] = [{ value: 12, label: '一拍二 · 12 格' }, { value: 24, label: '一拍一 · 24 格' }, { value: 60, label: '顺滑' }];

/** 一秒摆几格 */
export function Speed() {
  return <Choice options={PACES} value={useGarden((s) => s.fps)} onPick={useGarden((s) => s.setFps)} />;
}

/** 每一格的手痕变不变 */
export function Boil() {
  return <Toggle pressed={useGarden((s) => s.boil)} onPress={useGarden((s) => s.toggleBoil)}>手痕抖动</Toggle>;
}
