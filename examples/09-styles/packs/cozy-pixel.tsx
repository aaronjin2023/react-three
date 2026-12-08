// 温暖像素 ·「糕点出炉」：砖墙、烤炉、木地板的像素面包房，照配方依次点牛奶、奶酪、蛋挞，面包师跑去取，糕点一个个摆上案板。
// 复刻自 Game-Anything 风格包 cozy-pixel 的示例场景（MIT）；食物图标是 Kenney 的 CC0 素材。
import type { Group, Mesh } from 'three';
import { useRef, useState } from 'qi3d';
import { Pixels, Stage, Target, easeOut, lerp, rng, useImage, useNow, useRound, useTick } from '../host/index.ts';
import { rect } from '../host/draw.ts';
import type { Box, G, Pack } from '../host/index.ts';

const A = './assets/cozy-pixel/';
const PW = 240, PH = 140; // 作画用的像素格，放大四倍正好铺满舞台
const ITEMS: [x: number, y: number, file: string, name: string][] = [[55, 74, 'food-26.png', '奶酪'], [118, 60, 'food-7.png', '牛奶'], [181, 75, 'food-9.png', '蛋挞']];
const ORDER = [1, 0, 2];
const C = { outline: '#41273a', night: '#4e344d', plank: '#a96a5e', high: '#dc9d6d', glaze: '#f6c580', cream: '#fff0bf' };
const BAKER: Box = [-8, -25, 17, 31];

const DOOR = 120; // 面包师一开始站的地方（x）
const DASH = 0.4; // 小跑到一张桌子前用的秒数

// ---------- 画法 ----------

/** 不动的店面：砖墙、木地板、两扇窗、货架、烤炉、挂钩、三张小桌、案板 */
function backdrop(g: G) {
  rect(g, 0, 0, PW, PH, C.night);
  for (let y = 0; y < 80; y += 8) {
    for (let x = (y % 16 ? 0 : -15); x < PW; x += 30) {
      rect(g, x, y, 29, 7, y % 16 ? '#74475a' : '#6f4758');
      rect(g, x, y, 26, 1, '#935a60');
    }
  }
  for (let y = 81; y < PH; y += 9) {
    for (let x = (y % 18 ? 0 : -28); x < PW; x += 36) {
      rect(g, x, y, 35, 8, C.plank); rect(g, x, y, 35, 1, C.high); rect(g, x + 3, y + 5, 15, 1, '#884e50');
    }
  }
  for (const x of [19, 220]) {
    rect(g, x - 12, 15, 24, 33, '#422b44'); rect(g, x - 10, 17, 20, 29, '#977286');
    rect(g, x - 8, 19, 16, 25, '#b57f85'); rect(g, x - 7, 24, 14, 8, '#d19792');
    rect(g, x - 1, 16, 2, 31, '#523a4b'); rect(g, x - 12, 34, 24, 2, '#523a4b'); rect(g, x - 14, 46, 28, 4, C.high);
  }
  rect(g, 11, 59, 37, 19, C.outline); rect(g, 13, 60, 33, 17, '#80505b');
  rect(g, 18, 64, 7, 10, '#613948'); rect(g, 33, 64, 7, 10, '#613948');
  rect(g, 8, 56, 42, 5, C.high);
  for (const x of [15, 28, 35, 44]) { rect(g, x, 49, 5, 7, '#dcaa79'); rect(g, x, 48, 5, 2, '#e66f65'); }
  rect(g, 81, 21, 72, 32, C.outline); rect(g, 85, 25, 64, 28, '#975860');
  rect(g, 90, 30, 54, 23, '#51334a'); rect(g, 96, 34, 42, 19, '#442839');
  rect(g, 97, 52, 40, 4, C.glaze); rect(g, 79, 52, 76, 4, '#d58b64');
  for (const x of [57, 70, 166, 182]) { rect(g, x, 21, 11, 2, '#d69872'); rect(g, x + 3, 23, 5, 6, '#bf765f'); }
  const r = rng(87);
  for (let i = 0; i < 125; i++) {
    const x = Math.floor(r() * PW), y = Math.floor(88 + r() * 52);
    rect(g, x, y, 2 + (i % 5), 1, i % 5 ? '#d18c6a' : '#844e50');
  }
  for (const [x, y] of ITEMS) {
    rect(g, x - 17, y + 6, 35, 4, '#673b4d'); rect(g, x - 13, y - 6, 27, 16, C.outline);
    rect(g, x - 14, y - 7, 30, 8, C.high); rect(g, x - 12, y + 1, 26, 5, '#96594f'); rect(g, x - 10, y + 3, 2, 6, C.outline);
    rect(g, x + 9, y + 3, 2, 6, C.outline);
  }
  rect(g, 104, 101, 31, 3, '#724253'); rect(g, 107, 98, 25, 5, C.outline);
  rect(g, 109, 96, 21, 5, '#8f5753');
}

/** 面包师的一格：脚落在原点，step 是迈步时两只脚错开的像素 */
function baker(g: G, step: number) {
  rect(g, -8, 3, 17, 3, '#68394a');
  rect(g, -6, -6, 13, 9, C.outline); rect(g, -4, -8, 10, 10, '#efd4aa');
  rect(g, -7, -19, 13, 9, C.outline); rect(g, -6, -17, 11, 7, '#d78368');
  rect(g, -3, -16, 8, 6, '#ecaa79'); rect(g, 2, -15, 2, 2, C.outline);
  rect(g, -5, -22, 8, 5, C.cream); rect(g, -8, -24, 13, 5, C.cream); rect(g, -7, -25, 8, 2, '#fff8db');
  rect(g, -4, -6, 4, 6, '#b45e54');
  rect(g, -6, 1 - step, 4, 3, C.outline); rect(g, 3, -1 + step, 4, 3, C.outline);
  rect(g, 6, -6, 3, 4, '#ecaa79');
}

// ---------- 玩法 ----------

/** 一趟：取的是哪样料、第几秒取的 */
type Trip = { item: number; at: number };

/** 备料：照配方的顺序取，取错了提醒一句。trips 记下每一趟取的是哪样、第几秒取的 */
function useRecipe() {
  const [trips, setTrips] = useState<Trip[]>([]);
  const { progress, miss } = useRound();
  const now = useNow();
  const take = (item: number) => {
    if (ORDER[trips.length] !== item) return miss('看看底部的配方。');
    const next = [...trips, { item, at: now() }];
    setTrips(next);
    progress(next.length);
  };
  return { trips, take };
}

// ---------- 部件 ----------

/** 炉火的一格：四格循环，一秒换七格，轮到自己才露出来 */
function Flame({ beat }: { beat: number }) {
  const cel = useRef<Mesh>(null!);
  useTick((t, still) => { cel.current.visible = beat === (still ? 0 : Math.floor(t * 7) % 4); });
  return (
    <Pixels ref={cel} visible={beat === 0} box={[101, 37, 35, 16]} z={0.5} draw={(g) => {
      for (let i = 0; i < 9; i++) {
        const x = 101 + i * 4, h = 6 + ((i + beat * 3) % 5) * 2;
        rect(g, x, 51 - h, 3, h, i % 2 ? '#da7350' : '#ef9964');
        rect(g, x + 1, 50 - ((i + beat) % 4), 2, 3, '#f2b877');
      }
    }} />
  );
}

/** 一样料摆在小桌上的样子 */
function Dish({ x, y, file }: { x: number; y: number; file: string }) {
  const sprite = useImage(A + file);
  return (
    <Pixels box={[x - 12, y - 22, 24, 25]} z={1} draw={(g) => {
      rect(g, x - 9, y - 2, 19, 5, C.outline);
      rect(g, x - 8, y - 2, 17, 3, '#cc815e');
      g.drawImage(sprite, x - 12, y - 22, 24, 24);
    }} />
  );
}

/** 小桌上的一样料：取走之前摆在桌上；点它去取 */
function Ingredient({ item, taken, onTake }: { item: number; taken: boolean; onTake: () => void }) {
  const [x, y, file, name] = ITEMS[item];
  return (
    <>
      {!taken && <Dish x={x} y={y} file={file} />}
      <Target name={name} position={[x, y - 4, 0]} width={105} height={56} disabled={taken} onPress={onTake} />
    </>
  );
}

/** 面包师：站着一格、迈步一格；每取一样料就从上一处（from）小跑到那张桌子前（to），位置落在整像素上 */
function Baker({ from, to, since }: { from: number; to: number; since: number }) {
  const body = useRef<Group>(null!), stand = useRef<Mesh>(null!), stride = useRef<Mesh>(null!);
  useTick((t, still) => {
    const age = t - since;
    const stepping = age < 0.42 && !still && Math.floor(t * 12) % 2 === 1;
    body.current.position.x = Math.round(lerp(from, to, still ? 1 : easeOut(age / DASH)));
    stand.current.visible = !stepping;
    stride.current.visible = stepping;
  });
  return (
    <group ref={body} position={[DOOR, 95, 2]}>
      <Pixels ref={stand} box={BAKER} draw={(g) => baker(g, 0)} />
      <Pixels ref={stride} box={BAKER} visible={false} draw={(g) => baker(g, 2)} />
    </group>
  );
}

/** 取到料时桌上扬起的一粒糖屑，半秒就散。x 是那张桌子，since 是取到的时刻 */
function Crumb({ i, x, since }: { i: number; x: number; since: number }) {
  const bit = useRef<Mesh>(null!);
  useTick((t, still) => {
    const age = t - since;
    bit.current.visible = !still && age < 0.52;
    bit.current.position.set(Math.floor(x + (i - 4) * 2) + 1, Math.floor(69 - i % 4 * 3 - age * (13 + i)) + 1, 4);
  });
  return (
    <mesh ref={bit} visible={false}>
      <planeGeometry args={[2, 2]} />
      <meshBasicMaterial color={i % 2 ? C.glaze : C.cream} />
    </mesh>
  );
}

/** 炉口往上飘的一缕热气 */
function Wisp({ i }: { i: number }) {
  const wisp = useRef<Mesh>(null!);
  useTick((t, still) => { wisp.current.position.y = 42.5 - (still ? 0 : Math.floor(t * 5 + i * 3) % 11); });
  return (
    <mesh ref={wisp} position={[115.5 + i * 4, 42.5, 5]}>
      <planeGeometry args={[1, 3]} />
      <meshBasicMaterial color="#f4ceaa" transparent opacity={0x88 / 255} depthWrite={false} />
    </mesh>
  );
}

/** 案板上排开的糕点，取了几样料就出几个 */
function Pastries({ count }: { count: number }) {
  const pastry = useImage(A + 'food-15.png');
  return Array.from({ length: count }, (_, i) => (
    <Pixels key={i} box={[111 + i * 8, 88, 9, 9]} z={3 + i * 0.1} draw={(g) => g.drawImage(pastry, 111 + i * 8, 88, 9, 9)} />
  ));
}

// ---------- 场景 ----------

function Scene() {
  const { trips, take } = useRecipe();
  const table = (trip?: Trip) => (trip ? ITEMS[trip.item][0] : DOOR);
  const last = trips.at(-1);
  return (
    <Stage sky={C.night}>
      <group scale={[4, 4, 1]}>
        <Pixels box={[0, 0, PW, PH]} draw={backdrop} />
        {[0, 1, 2, 3].map((beat) => <Flame key={beat} beat={beat} />)}
        <Baker from={table(trips.at(-2))} to={table(last)} since={last?.at ?? -Infinity} />
        <Pastries count={trips.length} />
        {last && Array.from({ length: 9 }, (_, i) => <Crumb key={i} i={i} x={table(last)} since={last.at} />)}
        {[0, 1, 2].map((i) => <Wisp key={i} i={i} />)}
        {ITEMS.map((_, item) => (
          <Ingredient key={item} item={item} taken={trips.some((trip) => trip.item === item)} onTake={() => take(item)} />
        ))}
      </group>
    </Stage>
  );
}

export default {
  id: 'cozy-pixel',
  name: '温暖像素',
  kind: '2D',
  about: '铜色炉火照亮硬边像素。',
  title: '糕点出炉',
  hint: '依次点牛奶、奶酪和蛋挞。',
  win: '新鲜出炉！',
  goal: ORDER.length,
  tokens: {
    style: 'pixel',
    palette: { sky: '#4c2b44', surface: '#f9ce9e', ink: '#38243a', accent: '#ae4f43', "on-accent": '#ffffff', danger: '#9b3546', success: '#35614e', mid: '#8b4860', night: '#302033', ground: '#d48764' },
    type: { weight: 400, serif: false },
    radii: [0, 0],
    border: 3,
    shadow: '4px 4px 0 #38243a',
  },
  css: `
#room { background: #4e344d; }
#identity h1 { color: #ffe7ba; text-shadow: 4px 4px #472c43; }
#tools p { border: 2px solid var(--ga-ink); }
.target span { box-shadow: inset 0 2px #ffedb4, 2px 2px var(--ga-ink); }
.ga-button, .ga-hud, .ga-toast { box-shadow: inset 0 2px 0 #fff3cc, inset 0 -3px 0 #bd775e, 4px 4px 0 var(--ga-ink); }
.ga-hud { letter-spacing: -.04em; }
.ga-button:hover { box-shadow: inset 0 3px 0 #ffd1ad, 4px 4px 0 var(--ga-ink); }
`,
  Scene,
} satisfies Pack;
