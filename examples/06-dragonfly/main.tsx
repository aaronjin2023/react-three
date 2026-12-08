/** @jsxImportSource qi3d/dom */
// 机械蜻蜓的页面：3D 场景在 scene.tsx，控件在 hud.tsx，两边共用 store.ts；这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Bar, Hint, Hud, Page, Sep } from '../ui.tsx';
import { Amount, FlapToggle, Readout, Switch, TurnToggle } from './hud.tsx';
import { Scene } from './scene.tsx';
import { useRig } from './store.ts';

function App() {
  return (
    <Page skin="waste">
      {/* 点空白处：单独拔出来的全部装回去 */}
      <Canvas class="stage" camera={{ position: [8.4, 5.6, 11.4], fov: 36 }} onPointerMissed={useRig((s) => s.restore)}>
        <Scene />
      </Canvas>
      <Hud title="机械蜻蜓" unit="UNIT 06 / ODONATA-MK2">
        掉漆生锈的钢板机身，贴图是现画的；一个压得很低的太阳，一片干裂的地。每个零件只声明“装好时在哪、拆开时去哪”，拆分程度是 store 里的一个数，滑块、按钮和七十来个零件共用它。源码在 <code>examples/06-dragonfly/</code>。
      </Hud>
      <Hint lines={['拖动旋转 · 滚轮缩放', '悬停看零件名 · 点击单独拔出', '点空白处全部装回']} />
      <Bar><Switch /><Amount /><Sep /><FlapToggle /><TurnToggle /><Sep /><Readout /></Bar>
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
