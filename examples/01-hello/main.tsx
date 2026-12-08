/** @jsxImportSource qi3d/dom */
// 最小的例子：一个组件（box.tsx）用两次，各有各的状态。页面也是组件：<Canvas> 是那块 3D 画面，旁边是标题和提示。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Hint, Hud, Page } from '../ui.tsx';
import { Scene } from './box.tsx';

function App() {
  return (
    <Page>
      <Canvas class="stage"><Scene /></Canvas>
      <Hud title="你好，方块">
        两个组件实例，各有各的状态。悬停变色，点一下放大。源码在 <code>examples/01-hello/</code>：<code>box.tsx</code> 是方块，<code>main.tsx</code> 是页面。
      </Hud>
      <Hint lines={['悬停 · 点击']} />
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
