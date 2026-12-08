/** @jsxImportSource qi3d/dom */
// 流程工坊的页面：一个能操控的流程工具，做成纸模。院子在 yard.tsx，纸条在 hud.tsx，两边共用 store.ts；
// 流程怎么走是 model.ts 的规则。这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Hint, Hud, Page } from '../ui.tsx';
import { Controls } from './hud.tsx';
import { useFlow } from './store.ts';
import { Yard } from './yard.tsx';

// 调色和抗锯齿都在纸模的镜头里做，画布这边关掉
const GL = { antialias: false, alpha: false, powerPreference: 'high-performance' } as const;

function App() {
  const select = useFlow((s) => s.select);
  return (
    <Page skin="works">
      <Canvas class="stage" flat gl={GL} onPointerMissed={() => select(null)}>
        <Yard />
      </Canvas>
      <Hud title="流程工坊" />
      <Hint lines={['一步一座纸屋，稿车沿路送过去', '点纸屋选中一步，在底下改它怎么过', '到了关口，放行还是打回由你定']} />
      <Controls />
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
