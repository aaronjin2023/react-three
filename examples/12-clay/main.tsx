/** @jsxImportSource qi3d/dom */
// 黏土：一个手捏的小花园，一格一格地动。零件是 qi3d/clay 的 <Ball> <Slab> <Roll>，
// 摆什么在 data.ts，各样东西在 parts.tsx，整个花园在 garden.tsx，页面控件在 hud.tsx；这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { OrbitControls, Studio } from 'qi3d/kit';
import { Bar, Hint, Hud, Page, Sep } from '../ui.tsx';
import { Garden } from './garden.tsx';
import { Boil, Speed } from './hud.tsx';

function App() {
  return (
    <Page>
      <Canvas class="stage" camera={{ position: [13, 11.5, 22], fov: 30 }}>
        <Studio background="#efe5d6" ground="#efe5d6" fog={[45, 100]} size={30} sun={[7, 12, 6]}>
          <OrbitControls target={[0, 1.6, 0]} maxPolarAngle={1.5} minDistance={5} maxDistance={45} />
          <Garden />
        </Studio>
      </Canvas>
      <Hud title="黏土">
        手揉的团、压的板、搓的条，凑近了有指纹。每样东西只是几个零件拼的，动作照"现在是第几格"算，所以是一格一格的。源码在 <code>examples/12-clay/</code>。
      </Hud>
      <Hint lines={['点一下：捏一捏', '拖动旋转 · 滚轮凑近看指纹']} />
      <Bar><Speed /><Sep /><Boil /></Bar>
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
