/** @jsxImportSource qi3d/dom */
// 拼砌：一份图纸（model.ts，一个数组）一块块搭成小屋。积木是 qi3d/bricks 的 <Bricks>，
// 搭到第几块在 store.ts，3D 的那一摊在 yard.tsx，页面控件在 hud.tsx；这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { OrbitControls, Studio } from 'qi3d/kit';
import { Bar, Hint, Hud, Page, Sep } from '../ui.tsx';
import { Clear, Count, Finish, Progress, Sound, Step } from './hud.tsx';
import { Yard } from './yard.tsx';

function App() {
  return (
    <Page>
      <Canvas class="stage" camera={{ position: [30, 24, 38], fov: 30 }}>
        <Studio background="#e9e5dc" ground="#e9e5dc" fog={[60, 130]} size={44} sun={[10, 18, 8]}>
          <OrbitControls target={[-1, 4.5, -1]} maxPolarAngle={1.5} minDistance={12} maxDistance={80} />
          <Yard />
        </Studio>
      </Canvas>
      <Hud title="拼砌">
        带凸点的拼插积木。小屋是一个数组，一项一块，顺序就是搭的顺序；页面只说"搭到第几块"，落下来、扣上去是积木自己的事。源码在 <code>examples/11-bricks/</code>。
      </Hud>
      <Hint lines={['拖滑块：搭到哪一块', '拖动旋转 · 滚轮缩放']} />
      <Bar><Progress /><Count /><Sep /><Step /><Finish /><Clear /><Sep /><Sound /></Bar>
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
