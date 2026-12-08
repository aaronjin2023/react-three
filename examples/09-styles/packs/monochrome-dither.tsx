// 单色抖动 ·「镜面阵列」：只有墨和亮两个颜色的光学台，翻四面镜片，把光束一路折到右下的接收器。
// 复刻自 Game-Anything 风格包 monochrome-dither 的示例场景（MIT）；探险者和遗物是 Kenney 的 CC0 素材。
import type { Mesh } from 'three';
import { useMemo, useRef, useState } from 'qi3d';
import { H, LivePaint, Pixels, Stage, Target, W, useImage, useNow, useRound, useTick } from '../host/index.ts';
import { line, oval, rect, shape } from '../host/draw.ts';
import type { Box, G, Pack, Point } from '../host/index.ts';

const A = './assets/monochrome-dither/';
const INK = '#161b20', LIGHT = '#e8edde';
const MIRRORS: Point[] = [[239, 324], [489, 324], [489, 166], [726, 166]];
const NAMES = ['一号镜片', '二号镜片', '三号镜片', '四号镜片'];
const SOURCE: Point = [239, 440], RECEIVER: Point = [726, 383];
const ESCAPES: Point[] = [[138, 324], [489, 495], [138, 166], [726, 109]]; // 光在第几面镜片上没折对，就从这里射出去
const START = [0, 0, 0, 1], WIN = [1, 1, 1, 0]; // 四面镜片一开始的朝向，和全对时的朝向
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// 这个画风所有的层都是 <Pixels>：一个舞台像素画一个点、最近邻放大，抖动的格子和线条的锯齿才保得住

/** 从头数起，连续摆对了几面镜片 */
function aligned(tilts: readonly number[]) {
  const wrong = tilts.findIndex((tilt, i) => tilt !== WIN[i]);
  return wrong < 0 ? WIN.length : wrong;
}

// ---------- 画法 ----------

/** 八角的机壳：墨底亮边 */
function housing(g: G, x: number, y: number, halfWidth: number, halfHeight: number, thickness = 3) {
  const cut = 15;
  shape(g, [
    [x - halfWidth + cut, y - halfHeight], [x + halfWidth - cut, y - halfHeight],
    [x + halfWidth, y - halfHeight + cut], [x + halfWidth, y + halfHeight - cut],
    [x + halfWidth - cut, y + halfHeight], [x - halfWidth + cut, y + halfHeight],
    [x - halfWidth, y + halfHeight - cut], [x - halfWidth, y - halfHeight + cut],
  ], INK, LIGHT, thickness);
}

/** 机壳下沿的规则抖动：3 像素一格，照 4×4 拜耳矩阵点亮 38%（原版 recipes.mjs 的 dither） */
function shade(g: G, x: number, y: number, w: number, h: number) {
  const cell = 3, threshold = Math.round(0.38 * 16);
  g.fillStyle = LIGHT;
  for (let row = 0; row < h; row += cell) {
    for (let column = 0; column < w; column += cell) {
      if (BAYER[(row / cell % 4) * 4 + column / cell % 4] < threshold) {
        g.fillRect(x + column, y + row, Math.min(cell, w - column), Math.min(cell, h - row));
      }
    }
  }
}

/** 把一张小图压成墨、亮两色，绿底抠掉；cutout 时再从四边把连着的亮色抠空，明暗反过来 */
function monochrome(sprite: HTMLImageElement, cutout: boolean) {
  const canvas = document.createElement('canvas');
  const width = canvas.width = sprite.width, height = canvas.height = sprite.height;
  const g = canvas.getContext('2d')!;
  g.drawImage(sprite, 0, 0);
  const image = g.getImageData(0, 0, width, height), { data } = image;
  const colors = [INK, LIGHT].map((hex) => hex.slice(1).match(/../g)!.map((byte) => parseInt(byte, 16)));
  if (cutout) {
    const clear = (x: number, y: number) => {
      if (x < 0 || x >= width || y < 0 || y >= height) return;
      const i = (y * width + x) * 4;
      if (!data[i + 3] || data[i + 1] <= 95) return;
      data[i + 3] = 0;
      clear(x - 1, y); clear(x + 1, y); clear(x, y - 1); clear(x, y + 1);
    };
    for (let x = 0; x < width; x++) { clear(x, 0); clear(x, height - 1); }
    for (let y = 1; y < height - 1; y++) { clear(0, y); clear(width - 1, y); }
  }
  for (let i = 0; i < data.length; i += 4) {
    const [r, green, b] = data.subarray(i, i + 3);
    if (green > r * 1.45 && green > b * 1.45 && r < 95) data[i + 3] = 0;
    data.set(colors[Number((green > 95) !== cutout)], i);
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/** 不动的台子：两根立柱、上下横梁、光源、装着遗物的接收器 */
function backdrop(g: G, relic: HTMLCanvasElement) {
  rect(g, 0, 0, W, H, INK);
  for (const x of [104, 826]) {
    shape(g, [[x, 157], [x + 15, 121], [x + 30, 111], [x + 30, 482], [x + 16, 508], [x, 507]], LIGHT);
    line(g, [[x + 9, 164], [x + 9, 468]], INK, 3);
  }
  line(g, [[96, 162], [122, 104], [842, 104], [866, 158]], LIGHT, 3);
  line(g, [[104, 506], [856, 506]], LIGHT, 4);
  line(g, [[139, 518], [821, 518]], LIGHT, 2);
  for (const x of [157, 775]) {
    rect(g, x, 113, 31, 5, LIGHT);
    rect(g, x + 7, 122, 17, 3, LIGHT);
  }
  housing(g, ...SOURCE, 51, 42);
  shade(g, SOURCE[0] - 31, SOURCE[1] + 17, 62, 13);
  oval(g, ...SOURCE, 24, 24, LIGHT);
  oval(g, ...SOURCE, 12, 12, INK);
  housing(g, ...RECEIVER, 55, 60, 4);
  shade(g, RECEIVER[0] - 36, RECEIVER[1] + 33, 72, 13);
  g.drawImage(relic, RECEIVER[0] - 43, RECEIVER[1] - 47, 86, 86);
}

// ---------- 玩法 ----------

/** 镜片阵列：翻一面是一面，翻对了光就多折一段，翻回去也会退回来。flippedAt 是最近一次翻的时刻 */
function useMirrors() {
  const [bench, setBench] = useState({ tilts: START, flippedAt: -Infinity });
  const { progress } = useRound();
  const now = useNow();
  const flip = (i: number) => {
    const tilts = bench.tilts.map((tilt, k) => (k === i ? tilt ^ 1 : tilt));
    setBench({ tilts, flippedAt: now() });
    progress(aligned(tilts));
  };
  return { ...bench, lit: aligned(bench.tilts), flip };
}

// ---------- 部件 ----------

/** 压成两色的一张小图 */
function useBits(file: string, cutout = false) {
  const image = useImage(A + file);
  return useMemo(() => monochrome(image, cutout), [image, cutout]);
}

/** 不动的台子 */
function Bench() {
  const relic = useBits('relic.png');
  return <Pixels draw={(g) => backdrop(g, relic)} />;
}

/** 探险者：站立、迈步两格。光每多折对一面（lit）就往右挪一步，刚翻过镜片（flippedAt）的 0.4 秒里踏步 */
function Explorer({ lit, flippedAt }: { lit: number; flippedAt: number }) {
  const stand = useRef<Mesh>(null!), stride = useRef<Mesh>(null!);
  const standing = useBits('explorer.png', true), striding = useBits('step.png', true);
  useTick((t, still) => {
    const walking = !still && t - flippedAt < 0.4 && Math.floor(t * 9) % 2 === 1;
    stand.current.visible = !walking;
    stride.current.visible = walking;
  });
  return (
    <group position={[376 + lit * 44, 373, 1]}>
      <Pixels ref={stand} box={[-64, 0, 128, 128]} draw={(g) => g.drawImage(standing, -64, 0, 128, 128)} />
      <Pixels ref={stride} visible={false} box={[-64, 0, 128, 128]} draw={(g) => g.drawImage(striding, -64, 0, 128, 128)} />
    </group>
  );
}

/** 光束：从光源一路折到第一面没摆对的镜片再射出去；上面一串小点顺着光路往前跑 */
function Beam({ lit }: { lit: number }) {
  const path = [SOURCE, ...MIRRORS.slice(0, lit + 1), lit === WIN.length ? RECEIVER : ESCAPES[lit]];
  const xs = path.map(([x]) => x), ys = path.map(([, y]) => y);
  const left = Math.min(...xs) - 8, top = Math.min(...ys) - 8;
  const box: Box = [left, top, Math.max(...xs) + 8 - left, Math.max(...ys) + 8 - top];
  return (
    <>
      <Pixels box={box} z={2} deps={[lit]} draw={(g) => {
        line(g, path, INK, 13);
        line(g, path, LIGHT, 5);
      }} />
      <LivePaint res={1} pixel box={box} z={2.1} draw={(g, t, still) => {
        if (still) return;
        g.setLineDash([5, 22]);
        g.lineDashOffset = -t * 39;
        line(g, path, INK, 2);
      }} />
    </>
  );
}

/** 一面镜片：flipped 决定朝哪边斜；光已经照到它（on）时外框加粗。点它翻面 */
function Mirror({ i, flipped, on, onFlip }: { i: number; flipped: boolean; on: boolean; onFlip: () => void }) {
  const [x, y] = MIRRORS[i];
  const tilt = flipped ? -1 : 1;
  return (
    <>
      <Pixels box={[x - 54, y - 50, 108, 100]} z={3} deps={[flipped, on]} draw={(g) => {
        housing(g, x, y, 51, 47, on ? 4 : 2);
        shade(g, x - 33, y + 25, 66, 13);
        line(g, [[x - 28, y - tilt * 24], [x + 28, y + tilt * 24]], LIGHT, 11);
        line(g, [[x - 25, y - tilt * 24 - 2], [x + 25, y + tilt * 24 - 2]], INK, 2);
        oval(g, x, y, 5, 5, INK, LIGHT, 2);
      }} />
      <Target name={NAMES[i]} position={[x, y, 0]} width={108} height={99} text={false} onPress={onFlip} />
    </>
  );
}

/** 接收器亮起：一个亮盘，外加一圈从 since 那一刻起往外扩的光环 */
function Online({ since }: { since: number }) {
  const [x, y] = RECEIVER;
  return (
    <>
      <Pixels box={[x - 30, y - 30, 60, 60]} z={4} draw={(g) => {
        oval(g, x, y, 28, 28, LIGHT, INK, 3);
        oval(g, x, y, 13, 13, INK);
      }} />
      <LivePaint res={1} pixel box={[x - 58, y - 58, 116, 116]} z={4.1} draw={(g, t, still) => {
        const age = t - since;
        if (still || age >= 0.7) return;
        oval(g, x, y, 29 + age * 37, 29 + age * 37, null, LIGHT, 3);
      }} />
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { tilts, flippedAt, lit, flip } = useMirrors();
  return (
    <Stage sky={INK}>
      <Bench />
      <Explorer lit={lit} flippedAt={flippedAt} />
      <Beam lit={lit} />
      {MIRRORS.map((_, i) => <Mirror key={i} i={i} flipped={tilts[i] === 1} on={i <= lit} onFlip={() => flip(i)} />)}
      {lit === WIN.length && <Online since={flippedAt} />}
    </Stage>
  );
}

export default {
  id: 'monochrome-dither',
  name: '单色抖动',
  kind: '2D',
  about: '硬边剪影与规则抖动。',
  title: '镜面阵列',
  hint: '翻转镜片，把光束送到接收器。',
  win: '接收器已启动',
  goal: WIN.length,
  tokens: {
    style: '1-bit-dither',
    palette: { sky: '#161b20', surface: '#e8edde', ink: '#161b20', accent: '#303d46', "on-accent": '#ffffff', danger: '#4b222a', success: '#304c42', mid: '#7f8a81', night: '#161b20', ground: '#d0d9ca' },
    type: { weight: 600, serif: false, font: 'Menlo, var(--sans)' }, // 原版的 IBM Plex Mono 是等宽字
    radii: [0, 0],
    border: 2,
    shadow: '3px 3px 0 #78867f',
  },
  css: `
#room { background: var(--ga-ink); }
#identity h1 { color: var(--ga-surface); letter-spacing: -.065em; }
#tools p { border: 3px double var(--ga-ink); font-size: clamp(14px, 2.4cqw, 19px); }
.target:hover, .target:focus-visible { outline: 2px dashed var(--ga-surface); outline-offset: -9px; }
.target:focus-visible { outline: 2px solid var(--ga-surface); outline-offset: 2px; }
.ga-button { box-shadow: inset 0 0 0 1px var(--ga-surface), inset 0 0 0 2px var(--ga-ink); }
.ga-hud { border-style: dashed solid; }
.ga-toast { border-bottom: 5px solid var(--ga-ink); }
`,
  Scene,
} satisfies Pack;
