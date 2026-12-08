/** @jsxImportSource qi3d/dom */
// 小镇：零件在 parts.tsx，摆法在 data.ts，拼起来的镇子在 town.tsx，昼夜和选中的房子在 store.ts。这里是页面。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Bar, Hint, Hud, Page, Toggle } from '../ui.tsx';
import { useWorld } from './store.ts';
import { Town } from './town.tsx';

function NightToggle() {
  const night = useWorld((s) => s.night);
  return <Toggle pressed={night} onPress={useWorld((s) => s.toggleNight)} label="切换昼夜">{night ? '夜' : '昼'}</Toggle>;
}

function App() {
  const night = useWorld((s) => s.night);
  const select = useWorld((s) => s.select);
  return (
    <Page dark={night}>
      <Canvas class="stage" camera={{ position: [10, 9, 13.5], fov: 36 }} onPointerMissed={() => select(null)}>
        <Town />
      </Canvas>
      <Hud title="小镇">
        房子、树林、风车、小车都是只认属性的小组件，镇子是照一份数据把它们摆出来的；昼夜和选中的房子放在一个 store 里，下面这个按钮和场景共用它。源码在 <code>examples/02-town/</code>。
      </Hud>
      <Hint lines={['拖动旋转 · 滚轮缩放', '点房子看名字']} />
      <Bar><NightToggle /></Bar>
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
