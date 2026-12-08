// 画风图鉴：同一套 qi3d 写法换十三种画风，每种一个能玩完的小场景。地址里的 ?style=<编号> 选画风。
// 画风、配色和小场景出自 Game-Anything 的风格包（HKUDS，MIT），这里用 qi3d 的组件重写；说明见 README.md。
import { ErrorBoundary, Suspense, createRoot } from 'qi3d';
import { Failed, Hud, dress, listPacks } from './host/chrome.tsx';
import { CALM, useGame } from './host/game.ts';
import { Still, useMediaQuery } from './host/time.ts';
import { Tokens } from './host/world.tsx';
import type { Pack } from './host/pack.ts';
import lowPoly from './packs/low-poly-diorama.tsx';
import toon from './packs/toon-3d.tsx';
import clay from './packs/clay-stopmotion.tsx';
import voxel from './packs/voxel-workshop.tsx';
import ink from './packs/ink-and-paper.tsx';
import paperCut from './packs/paper-cut-theatre.tsx';
import wash from './packs/textured-wash.tsx';
import comic from './packs/bold-comic.tsx';
import vector from './packs/flat-vector.tsx';
import cozy from './packs/cozy-pixel.tsx';
import chunky from './packs/chunky-8bit.tsx';
import dither from './packs/monochrome-dither.tsx';
import neon from './packs/neon-instrument.tsx';

// 先三维，再 2.5D，再二维
const PACKS: Pack[] = [lowPoly, toon, clay, voxel, ink, paperCut, wash, comic, vector, cozy, chunky, dither, neon];

// 地址里的编号只拿来在这张表里找，找不到就用第一个
const params = new URLSearchParams(location.search);
const pack = PACKS.find((p) => p.id === params.get('style')) ?? PACKS[0];

/** 一个画风的一局：把它的 tokens 和"减少动效"的开关交给场景，旁边挂上页面那几行字 */
function Gallery({ pack }: { pack: Pack }) {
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
createRoot(document.getElementById('stage')!, { flat: true, frameloop: params.has('step') ? 'never' : 'always' })
  .render(<Gallery pack={pack} />);
