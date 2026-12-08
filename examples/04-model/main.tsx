/** @jsxImportSource qi3d/dom */
// 角色：页面上两组按钮写 store，3D 里的队伍（troupe.tsx）读 store。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Bar, Choice, Hint, Hud, Page, Sep } from '../ui.tsx';
import { useShow } from './store.ts';
import { Stage } from './troupe.tsx';

const ANIMATIONS = [{ value: 'idle', label: '待机' }, { value: 'walk', label: '行走' }];
const COUNTS = [1, 3, 5].map((value) => ({ value, label: `${value} 个` }));

function Controls() {
  const { animation, count, play, line } = useShow();
  return (
    <Bar>
      <Choice options={ANIMATIONS} value={animation} onPick={play} />
      <Sep />
      <Choice options={COUNTS} value={count} onPick={line} />
    </Bar>
  );
}

function App() {
  return (
    <Page>
      <Canvas class="stage"><Stage src="./wanderer.glb" /></Canvas>
      <Hud title="角色">
        <code>&lt;Model&gt;</code> 加载 GLB，没好之前由 <code>&lt;Suspense&gt;</code> 显示占位。同一个文件可以摆多份，换动画时自动过渡。源码在 <code>examples/04-model/</code>。
      </Hud>
      <Hint lines={['拖动旋转 · 滚轮缩放']} />
      <Controls />
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
