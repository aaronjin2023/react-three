/** @jsxImportSource qi3d/dom */
// 叠纸：七张纸片散在桌上，点哪张哪张翻到最上面。
// 纸片在 parts.tsx，内容在 data.ts，摆法在 layout.ts，拼起来的桌面在 desk.tsx，顺序和发牌次数在 store.ts。这里是页面。
import { createRoot } from 'qi3d/dom';
import { Bar, Hint, Hud, Page, Sep } from '../ui.tsx';
import { Desk } from './desk.tsx';
import { DealButton, TopCard } from './hud.tsx';

function App() {
  return (
    <Page>
      <div class="stage"><Desk /></div>
      <Hud title="叠纸">
        SVG 示例。组件、hooks、store 和 3D 那边是同一份，页面里的 <code>&lt;svg&gt;</code> 直接写 SVG 标签，动起来用 kit 里的 Motion 和 Draw（底下是 GSAP）。点哪张哪张翻到最上面：SVG 里谁写在后面谁盖在上面，所以这只是把 store 里的数组换个顺序，下面的工具条和桌面共用它。源码在 <code>examples/10-svg/</code>。
      </Hud>
      <Hint lines={['点击 · Tab 再回车']} />
      <Bar><TopCard /><Sep /><DealButton /></Bar>
    </Page>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
