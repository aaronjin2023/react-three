/** @jsxImportSource qi3d/dom */
// 积木：点哪儿砌哪儿。数据在 store.ts（一个数组），3D 的零件在 bricks.tsx，页面控件在 hud.tsx；这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { OrbitControls, Studio } from 'qi3d/kit';
import { Bar, Hint, Hud, Page, Sep } from '../ui.tsx';
import { Site } from './bricks.tsx';
import { Clear, Count, Palette } from './hud.tsx';

function App() {
  return (
    <Page>
      <Canvas class="stage" camera={{ position: [9, 8, 12], fov: 36 }}>
        <Studio background="#f2efe8" ground="#f2efe8" fog={[26, 60]} size={26}>
          <OrbitControls target={[0, 1, 0]} maxPolarAngle={1.5} minDistance={5} maxDistance={40} />
          <Site />
        </Studio>
      </Canvas>
      <Hud title="积木">
        场景由一个数组决定：点一下往数组里加一项，就多一块。点地面或积木的面来砌，右键（或按住 Shift 点）拆掉。源码在 <code>examples/03-builder/</code>。
      </Hud>
      <Hint lines={['左键砌 · 右键拆', '拖动旋转 · 滚轮缩放']} />
      <Bar><Palette /><Sep /><Count /><Clear /></Bar>
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
