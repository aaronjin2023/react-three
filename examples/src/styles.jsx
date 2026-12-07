// 画风图鉴：同一套 qi3d 写法换十三种画风，每种一个能玩完的小场景。地址里的 ?style=<编号> 选画风。
// 画风、配色和小场景出自 Game-Anything 的风格包（HKUDS，MIT），这里用 qi3d 的组件重写；说明见 styles/README.md。
import { ErrorBoundary, Suspense, createRoot } from 'qi3d';
import { Failed, Hud, dress, listPacks } from './styles/host/chrome.jsx';
import { CALM, useGame } from './styles/host/game.js';
import { Still, useMediaQuery } from './styles/host/time.js';
import { Tokens } from './styles/host/world.jsx';
import lowPoly from './styles/low-poly-diorama.jsx';
import toon from './styles/toon-3d.jsx';
import clay from './styles/clay-stopmotion.jsx';
import voxel from './styles/voxel-workshop.jsx';
import ink from './styles/ink-and-paper.jsx';
import paperCut from './styles/paper-cut-theatre.jsx';
import wash from './styles/textured-wash.jsx';
import comic from './styles/bold-comic.jsx';
import vector from './styles/flat-vector.jsx';
import cozy from './styles/cozy-pixel.jsx';
import chunky from './styles/chunky-8bit.jsx';
import dither from './styles/monochrome-dither.jsx';
import neon from './styles/neon-instrument.jsx';

// 先三维，再 2.5D，再二维
const PACKS = [lowPoly, toon, clay, voxel, ink, paperCut, wash, comic, vector, cozy, chunky, dither, neon];

// 地址里的编号只拿来在这张表里找，找不到就用第一个
const params = new URLSearchParams(location.search);
const pack = PACKS.find((p) => p.id === params.get('style')) ?? PACKS[0];

/** 一个画风的一局：把它的 tokens 和"减少动效"的开关交给场景，旁边挂上页面那几行字 */
function Gallery({ pack }) {
  const still = useMediaQuery(CALM);
  return (
    <Tokens.Provider value={pack.tokens}>
      <Still.Provider value={still}>
        <Hud counter={pack.counter} />
        <ErrorBoundary fallback={(error) => <Failed error={error} />}>
          <Suspense fallback={null}>
            <pack.Scene />
          </Suspense>
        </ErrorBoundary>
      </Still.Provider>
    </Tokens.Provider>
  );
}

dress(pack);
listPacks(PACKS, pack);
useGame.getState().actions.begin(pack);

// 自测用：地址带 ?step 时不自己跑，由 canvas.__qi3d.advance(秒) 一帧一帧推，画面就能逐帧复现
createRoot(document.getElementById('stage'), { flat: true, frameloop: params.has('step') ? 'never' : 'always' })
  .render(<Gallery pack={pack} />);
