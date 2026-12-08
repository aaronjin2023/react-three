/** @jsxImportSource qi3d/dom */
// 画布外面的那一圈页面，全是组件：跟着画风换的皮、左边的画风列表，还有跟着这一局变的计数、提示、结果和"再玩一次"。
// 这一局的数都从 game.ts 的 store 里读，和画布里的场景共用。
import { useEffect, useRef } from 'qi3d/dom';
import type { QiNode } from 'qi3d';
import { useGame } from './game.ts';
import type { Pack, StyleTokens } from './pack.ts';

/** 一个画风的皮：一组 --ga-* 变量 */
const skin = ({ palette, radii, border, shadow, type }: StyleTokens) => ({
  ...Object.fromEntries(Object.entries(palette).map(([role, hex]) => [`--ga-${role}`, hex])),
  '--ga-radius-action': `${radii[0]}px`,
  '--ga-radius-edge': `${radii[1]}px`,
  '--ga-border': `${border}px`,
  '--ga-shadow': shadow,
  '--ga-weight': String(type.weight),
  '--ga-font': type.font ?? (type.serif ? 'var(--serif)' : 'var(--sans)'),
});

/** 整页穿上这个画风的皮：那组变量，加它自己的几条规则；标签页的标题也跟着换 */
export function Skin({ pack, children }: { pack: Pack; children?: QiNode }) {
  useEffect(() => { document.title = `${pack.title} · ${pack.name} · 砌 qi3d`; }, [pack]);
  return (
    <div class="styles" style={skin(pack.tokens)}>
      <style>{pack.css}</style>
      {children}
    </div>
  );
}

/** 列表里的一行；当前这个标出来，并且滚到看得见的地方（窄屏上这排是横着滚的） */
function PackLink({ pack, n, current }: { pack: Pack; n: number; current: boolean }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => { if (current) link.current!.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [current]);
  return (
    <li>
      <a ref={link} href={`?style=${pack.id}`} aria-current={current ? 'page' : undefined}>
        <span class="n">{String(n).padStart(2, '0')}</span><span class="name">{pack.name}</span><span class="kind">{pack.kind}</span>
      </a>
    </li>
  );
}

/** 左边的画风列表。换画风就是换地址里的 ?style= */
export function PackList({ packs, current }: { packs: readonly Pack[]; current: Pack }) {
  return (
    <nav id="packs" aria-label="画风">
      <a class="back" href="../">← 砌 qi3d</a>
      <h2>画风图鉴</h2>
      <p>{current.about}</p>
      <ol id="list">{packs.map((pack, i) => <PackLink key={pack.id} pack={pack} n={i + 1} current={pack === current} />)}</ol>
      <p class="credit">画风和小场景出自 Game-Anything（HKUDS，MIT），这里用 qi3d 重写。模型和贴图是 Kenney 的 CC0 素材。</p>
    </nav>
  );
}

const fraction = (count: number, goal: number) => `${count} / ${goal}`;

/** 计数。counter 是这个画风自己的计数写法 */
function Score({ counter = fraction }: { counter?: Pack['counter'] }) {
  const count = useGame((game) => game.count), goal = useGame((game) => game.goal);
  return <span id="score" class="ga-hud">{counter(count, goal)}</span>;
}

/** 画面底下那行提示 */
function Prompt() {
  return <p role="status">{useGame((game) => game.hint)}</p>;
}

/** 画面中间的那句结果 */
function Result() {
  const toast = useGame((game) => game.toast);
  return <output id="result" class="ga-toast" aria-live="polite" hidden={!toast} data-tone={toast?.tone}>{toast?.text}</output>;
}

/** 再玩一次：重来就是重新载入，和换画风一样 */
function Restart() {
  const over = useGame((game) => game.status === 'over');
  return <button id="restart" type="button" class="ga-button" hidden={!over} onClick={() => location.reload()}>再玩一次</button>;
}

/** 右边那间屋子：children 是舞台（画布），四周压着标题、计数、提示、结果 */
export function Room({ title, counter, children }: { title: string; counter?: Pack['counter']; children?: QiNode }) {
  return (
    <main id="room">
      {children}
      <header id="identity"><h1>{title}</h1><Score counter={counter} /></header>
      <footer id="tools"><Prompt /><Restart /></footer>
      <Result />
    </main>
  );
}
