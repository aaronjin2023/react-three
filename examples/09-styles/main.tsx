/** @jsxImportSource qi3d/dom */
// 画风图鉴：同一套 qi3d 写法换十三种画风，每种一个能玩完的小场景。地址里的 ?style=<编号> 选画风。
// 画风、配色和小场景出自 Game-Anything 的风格包（HKUDS，MIT），这里用 qi3d 的组件重写；说明见 README.md。
// 页面壳（host/chrome.tsx）和画布里的那一局（host/gallery.tsx）共用 host/game.ts 的 store；这里只把它们摆到一页上。
import { Canvas } from 'qi3d';
import { createRoot, useState } from 'qi3d/dom';
import { PackList, Room, Skin } from './host/chrome.tsx';
import { Gallery } from './host/gallery.tsx';
import { useRound } from './host/game.ts';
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

// 自测用：地址带 ?step 时不自己跑，由 canvas.__qi3d.advance(秒) 一帧一帧推，画面就能逐帧复现
const FRAMELOOP = params.has('step') ? 'never' : 'always';

function App() {
  const { begin } = useRound();
  useState(() => begin(pack)); // 开局要赶在场景出现之前：放在第一遍渲染里，只跑一次
  return (
    <Skin pack={pack}>
      <PackList packs={PACKS} current={pack} />
      <Room title={pack.title} counter={pack.counter}>
        <Canvas class="stage" flat frameloop={FRAMELOOP}>
          <Gallery pack={pack} />
        </Canvas>
      </Room>
    </Skin>
  );
}

createRoot(document.getElementById('app')!).render(<App />);
