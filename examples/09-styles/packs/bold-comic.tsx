// 粗线漫画 ·「太空救援」：放射色带和网点铺底，三艘停摆的飞船困在圈里，点一下就被拖回底下的基地。
// 复刻自 Game-Anything 风格包 bold-comic 的示例场景（MIT）；飞船是 Kenney 的 CC0 素材。
import type { Group } from 'three';
import { useRef, useState } from 'qi3d';
import { H, Paint, Sprite, Stage, Target, W, easeOut, rng, useImage, useNow, useRound, useTick } from '../host/index.ts';
import { line, oval, rect, shape } from '../host/draw.ts';
import type { Box, G, GroupProps, Pack } from '../host/index.ts';

const A = './assets/bold-comic/';
const SHIPS = [[244, 296], [468, 174], [706, 289]];
const FILES = ['red.png', 'green.png', 'blue.png'];
const NAMES = ['红色飞船', '绿色飞船', '蓝色飞船'];
const INK = '#241f3a';
const TOW = 0.48; // 拖回基地的秒数

/** 不动的底版：十六道放射色带、边上的网点、零星的高光、底下两层地面 */
function backdrop(g: G) {
  rect(g, 0, 0, W, H, '#e3a94b');
  const swatches = ['#e2a936', '#be554c', '#f3cf74', '#d57a43'];
  for (let i = 0; i < 16; i++) {
    const angle = i * Math.PI / 8;
    shape(g, [[510, 404], [510 + 800 * Math.cos(angle), 404 + 800 * Math.sin(angle)],
      [510 + 800 * Math.cos(angle + 0.154), 404 + 800 * Math.sin(angle + 0.154)]], swatches[i % swatches.length]);
  }
  for (let y = 12; y < H; y += 8) {
    for (let x = 6; x < W; x += 8) {
      if ((x < 165 || x > 790 || y > 445) && (x + y) % 7 < 4) oval(g, x, y, 1.65, 1.65, '#57324358');
    }
  }
  const random = rng(113);
  for (let i = 0; i < 37; i++) {
    const x = random() * W, y = random() * H;
    if (SHIPS.some(([a, b]) => Math.hypot(x - a, y - b) < 90)) continue;
    line(g, [[x - 4, y + 2], [x + 3, y - 1]], '#fff2b9', 1.8);
  }
  shape(g, [[0, 495], [105, 466], [345, 455], [615, 477], [960, 432], [960, H], [0, H]], INK);
  shape(g, [[29, 515], [256, 486], [431, 490], [637, 509], [859, 469], [960, 474], [960, H], [0, H]], '#754255');
  for (let i = 0; i < 18; i++) line(g, [[14 + i * 54, 540], [46 + i * 54, 537]], '#e3a870', 2.4);
}

// ---------- 玩法 ----------

/** 救援：记下每艘飞船是第几秒被拖走的 */
function useRescue() {
  const [towedAt, setTowedAt] = useState<Record<number, number>>({}); // 飞船的序号 → 拖走的时刻
  const { progress } = useRound();
  const now = useNow();
  const tow = (i: number) => {
    const next = { ...towedAt, [i]: now() };
    setTowedAt(next);
    progress(Object.keys(next).length);
  };
  return { towedAt, tow };
}

// ---------- 部件 ----------

/** 一艘船的贴图、宽度、歪多少；其余属性（ref、scale…）落在它转动的那层组上 */
type CraftProps = { src: string; size: number; tilt: number } & GroupProps;

/** 飞船贴图按宽 size 摆出来占的范围，中心在原点 */
function useHull(src: string, size: number) {
  const image = useImage(src);
  const h = size * image.height / image.width;
  const box: Box = [-size / 2, -h / 2, size, h];
  return { image, box };
}

/** 飞船底下那块墨色硬影：同一张贴图印成一色，固定往右下错开，不跟着船身转。ref 给外面缩放 */
function Cast({ src, size, tilt, ...props }: CraftProps) {
  const { image, box } = useHull(src, size);
  return (
    <group position={[3, 5, 0]}>
      <group rotation-z={tilt} {...props}>
        <Paint box={box} draw={(g) => {
          g.drawImage(image, ...box);
          g.globalCompositeOperation = 'source-in';
          rect(g, ...box, INK);
        }} />
      </group>
    </group>
  );
}

/** 船身。ref 给外面缩放 */
function Hull({ src, size, tilt, ...props }: CraftProps) {
  const { box } = useHull(src, size);
  return <group rotation-z={tilt} {...props}><Sprite src={src} box={box} z={0.1} /></group>;
}

/** 停摆的飞船在圈里上下漂；towedAt 是被拖走的时刻，之后边缩小边落到基地排好。等着的时候能点 */
function Ship({ i, towedAt, onTow }: { i: number; towedAt?: number; onTow: () => void }) {
  const ship = useRef<Group>(null!), streaks = useRef<Group>(null!), cast = useRef<Group>(null!), hull = useRef<Group>(null!);
  const [x, y] = SHIPS[i];
  const waiting = towedAt == null;
  const craft = { src: A + FILES[i], size: 92, tilt: (i - 1) * 0.21 };
  useTick((t, still) => {
    const age = towedAt == null ? 0 : t - towedAt;
    const moving = !waiting && !still && age < TOW;
    const step = waiting ? 0 : moving ? easeOut(age / TOW) : 1;
    ship.current.position.x = x + (393 + i * 100 - x) * step;
    ship.current.position.y = y + (481 - y) * step + (still || step ? 0 : Math.sin(t * 2.4 + i) * 7);
    streaks.current.visible = moving;
    cast.current.scale.setScalar(1 - step * 43 / 92);
    hull.current.scale.copy(cast.current.scale);
  });
  return (
    <>
      <group ref={ship} position={[x, y, 1 + i]}>
        {waiting && (
          <Paint box={[-60, -56, 120, 112]} draw={(g) => {
            oval(g, 0, 0, 57, 53, '#f6dc9430', INK, 2.6);
            for (const side of [-1, 1]) line(g, [[side * 43, -35], [side * 54, -50]], INK, 2.5);
          }} />
        )}
        <group ref={streaks} visible={false}>
          <Paint box={[-20, -86, 62, 56]} z={0.1} draw={(g) => {
            for (let n = 0; n < 5; n++) line(g, [[8 * n - 16, -34 - n * 3], [12 * n - 11, -83]], INK, 2.1);
          }} />
        </group>
        <group position-z={0.2}>
          <Cast ref={cast} {...craft} />
          <Hull ref={hull} {...craft} />
        </group>
      </group>
      <Target name={NAMES[i]} position={[x, y, 0]} width={100} height={84} disabled={!waiting} onPress={onTow} />
    </>
  );
}

/** 自己的救援船：每拖走一艘（lastTow 是最近那次的时刻）就往上一蹿，再落回原位 */
function Pilot({ lastTow }: { lastTow: number }) {
  const ship = useRef<Group>(null!);
  const craft = { src: A + 'pilot.png', size: 136, tilt: -0.09 };
  useTick((t, still) => {
    ship.current.position.y = 411 - (still ? 0 : Math.max(0, 1 - (t - lastTow) / 0.44) * 24);
  });
  return (
    <group ref={ship} position={[489, 411, 5]}>
      <Cast {...craft} />
      <Hull {...craft} />
    </group>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { towedAt, tow } = useRescue();
  return (
    <Stage sky="#e3a94b">
      <Paint draw={backdrop} />
      {SHIPS.map((_, i) => <Ship key={i} i={i} towedAt={towedAt[i]} onTow={() => tow(i)} />)}
      <Pilot lastTow={Math.max(...Object.values(towedAt))} />
    </Stage>
  );
}

export default {
  id: 'bold-comic',
  name: '粗线漫画',
  kind: '2D',
  about: '专色网点与漫画构图。',
  title: '太空救援',
  hint: '点击三艘停摆的飞船，将它们拖回基地。',
  win: '救援成功！',
  goal: SHIPS.length,
  tokens: {
    style: 'pop-comic',
    palette: { sky: '#e3a94b', surface: '#ffe174', ink: '#241f3a', accent: '#842950', "on-accent": '#ffffff', danger: '#a7353a', success: '#20584d', mid: '#553061', night: '#241f3a', ground: '#c7709f' },
    type: { weight: 400, serif: false, font: 'Impact, "Arial Narrow", var(--sans)' }, // 原版的 Anton 是窄体粗黑，计数的数字靠它
    radii: [0, 0],
    border: 3,
    shadow: '5px 5px 0 #241f3a',
  },
  css: `
#room { background: var(--ga-sky); }
#identity h1 { background: var(--ga-on-accent); padding: 4px 14px; box-shadow: var(--ga-shadow); transform: rotate(-3deg); }
#score { transform: rotate(3deg); }
#tools p { border: var(--ga-border) solid var(--ga-ink); }
.target span { transform: skew(-6deg); }
.ga-hud, .ga-toast { letter-spacing: .055em; }
.ga-toast { transform: rotate(-2deg); }
`,
  Scene,
} satisfies Pack;
