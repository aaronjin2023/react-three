/** @jsxImportSource qi3d/dom */
// 任务沙盘的页面：3D 的桌面在 board.tsx，控件在 hud.tsx，两边共用 store.ts；这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Hint, Hud, Page } from '../ui.tsx';
import { Scene } from './board.tsx';
import { Controls } from './hud.tsx';
import { FOV, fitCamera } from './layout.ts';
import { useBoard } from './store.ts';

// 机位按打开时窗口的宽高比算一次：退到三个托盘都进画面为止
const CAMERA = { position: fitCamera(innerWidth / innerHeight), fov: FOV };

function App() {
  const select = useBoard((s) => s.select);
  return (
    <Page skin="desk">
      <Canvas class="stage" camera={CAMERA} onPointerMissed={() => select(null)}>
        <Scene />
      </Canvas>
      <Hud title="任务沙盘">
        一个任务一块木块，三个托盘是待办、进行中、完成。木块摆在哪由 store 里的一个数组决定，拖动就是改这个数组，底下的控件改的也是它；改动存在这个浏览器里。源码在 <code>examples/07-board/</code>。
      </Hud>
      <Hint lines={['拖木块换托盘、调顺序', '点一下选中 · 木块越高越要紧', '拖空白处转视角 · 滚轮缩放']} />
      <Controls />
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
