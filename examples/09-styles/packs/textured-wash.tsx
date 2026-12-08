// 肌理淡彩 ·「放风筝」：水彩的远山和草坡，近处压一棵果树；从低到高点三阵风，风筝一段段升上去。
// 复刻自 Game-Anything 风格包 textured-wash 的示例场景（MIT）；小树、树丛、房子是 Kenney 的 CC0 素材。
import { DoubleSide } from 'three';
import type { BufferGeometry, Group } from 'three';
import { useMemo, useRef, useState } from 'qi3d';
import { H, LivePaint, Paint, Stage, Target, W, easeOut, lerp, rng, useImage, useNow, useRound, useTick } from '../host/index.ts';
import { line, oval, pointsOnCurve, rect, shape } from '../host/draw.ts';
import type { G, Ink, Pack, Point } from '../host/index.ts';

const A = './assets/textured-wash/';
const WINDS: Point[] = [[299, 267], [505, 198], [704, 134]];
const NAMES = ['低处来风', '半空来风', '高处来风'];
const HAND: Point = [493, 422]; // 攥线的那只手
const GROUNDED: Point = [226, 330]; // 风筝一开始停的地方
const CLIMB = 0.85; // 升一段用的秒数
const SEGS = 32;
// 线带子每一段两个三角形，顶点两两成对排在线的两侧
const STRIP = Uint16Array.from({ length: SEGS * 6 }, (_, n) => 2 * Math.floor(n / 6) + [0, 1, 2, 1, 3, 2][n % 6]);

/** 借到 n 阵风以后风筝停在哪 */
const perch = (n: number): Point => (n ? [WINDS[n - 1][0] + 22, WINDS[n - 1][1] - 5] : GROUNDED);

// ---------- 画法 ----------

/** 一层山或草坡：从左下角起，沿这些点起伏到右下角 */
function sweep(g: G, points: readonly Point[], fill: Ink) {
  g.beginPath();
  g.moveTo(0, H);
  g.lineTo(...points[0]);
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i], [px, py] = points[i - 1];
    g.bezierCurveTo((x + px) / 2, py, (x + px) / 2, y, x, y);
  }
  g.lineTo(W, H);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
}

function fruitTree(g: G, x: number, y: number, s: number, variant: number) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  shape(g, [[-13, 8], [-7, -57], [-27, -96], [-20, -99], [-1, -70], [14, -110], [21, -108], [10, -55], [11, 8]], '#735944');
  line(g, [[1, -8], [1, -34], [9, -68]], '#d3a569', 2);
  const r = rng(57 + variant);
  const tones = ['#57725283', '#6f8b5085', '#988f547c', '#a3a46e91', '#476a5c72', '#c3ae66a4', '#8194549c'];
  for (let i = 0; i < 133; i++) {
    const th = r() * Math.PI * 2, radius = Math.sqrt(r());
    const px = Math.cos(th) * 88 * radius, py = -108 + Math.sin(th) * 67 * radius, size = 6 + r() * 22;
    oval(g, px, py, size, size * 0.66, tones[(i + variant) % tones.length], null, 1, th);
    if (i % 9 === 0) {
      oval(g, px, py, 5.3, 4.6, '#ac5547d9');
      oval(g, px - 1, py - 1, 1.9, 1.4, '#f4ba7e');
    }
  }
  g.restore();
}

/** 远处不动的那张：淡彩天、云、五层山坡、草痕、一排小树、两间房子、纸纹 */
function backdrop(g: G, { tree, grove, house }: Record<'tree' | 'grove' | 'house', HTMLImageElement>) {
  const wash = g.createLinearGradient(0, 0, 0, H);
  wash.addColorStop(0, '#edccae');
  wash.addColorStop(0.45, '#fcdfac');
  wash.addColorStop(1, '#efe2a8');
  rect(g, 0, 0, W, H, wash);
  const r = rng(244);
  for (let i = 0; i < 85; i++) {
    const x = r() * W, y = 25 + r() * 220;
    oval(g, x, y, 36 + r() * 100, 10 + r() * 22, i % 4 ? '#fff3c822' : '#b5adbd1d', null, 1, -0.13);
  }
  oval(g, 797, 96, 55, 55, '#ffd09167');
  sweep(g, [[0, 293], [200, 208], [388, 326], [558, 270], [720, 310], [960, 204]], '#abb3a1af');
  sweep(g, [[0, 368], [187, 308], [355, 356], [617, 278], [787, 320], [960, 255]], '#96a88bbb');
  sweep(g, [[0, 412], [180, 359], [371, 389], [614, 319], [793, 349], [960, 313]], '#829a74de');
  sweep(g, [[0, 439], [187, 400], [394, 440], [611, 355], [800, 408], [960, 373]], '#9b9d60');
  sweep(g, [[0, 493], [187, 423], [394, 464], [700, 409], [960, 454]], '#aea66a');
  shape(g, [[0, 522], [259, 472], [552, 483], [746, 461], [960, 484], [960, 560], [0, 560]], '#bdad72');
  for (let i = 0; i < 360; i++) {
    const x = r() * W, y = 367 + r() * 193, sz = 2 + r() * 14;
    if (y < 424 && x < 240) continue;
    oval(g, x, y, sz, 0.9 + r() * 2.5, i % 5 ? '#d6c48775' : '#62784e98', null, 1, -0.15);
  }
  for (let i = 0; i < 11; i++) {
    const size = 44 + i % 4 * 12;
    g.drawImage(i % 3 ? tree : grove, 20 + i * 96, 370 + i % 3 * 9, size, size);
  }
  g.drawImage(house, 624, 355, 77, 77);
  g.drawImage(house, 720, 361, 54, 54);
  for (let i = 0; i < 12900; i++) {
    const x = r() * W, y = r() * H;
    rect(g, x, y, 0.5 + r() * 1.4, 0.3 + r(), i % 5 ? '#7c563615' : '#fff7c53e');
  }
}

/** 压在最前面的那张：果树、右下角的树丛、一丛丛草 */
function foreground(g: G, grove: HTMLImageElement) {
  fruitTree(g, 63, 509, 1.72, 4);
  g.drawImage(grove, 744, 250, 325, 325);
  const r = rng(104);
  for (let i = 0; i < 100; i++) {
    const x = r() * W, y = 505 + r() * 65, h = 6 + r() * 29;
    line(g, [[x, y], [x - 3, y - h / 2], [x + Math.sin(i) * 5, y - h]], i % 3 ? '#627747aa' : '#b07553', 1.5);
    if (i % 9 === 0) oval(g, x + Math.sin(i) * 5, y - h, 3, 1.8, '#f9d0a0');
  }
}

/** 把一串点铺成宽 width 的带子，写进 out：每个点一左一右两个顶点（配 STRIP 的索引） */
function ribbon(points: readonly Point[], width: number, out: Float32Array) {
  const last = points.length - 1;
  for (const [i, [x, y]] of points.entries()) {
    const [ax, ay] = points[Math.max(i - 1, 0)], [bx, by] = points[Math.min(i + 1, last)];
    const half = width / 2 / Math.hypot(bx - ax, by - ay);
    const nx = (ay - by) * half, ny = (bx - ax) * half;
    out.set([x + nx, y + ny, 0, x - nx, y - ny, 0], i * 6);
  }
}

// ---------- 玩法 ----------

/** 借风：得从最低的一阵借起。rides 按先后记下每借到一阵是第几秒 */
function useWinds() {
  const [rides, setRides] = useState<number[]>([]);
  const { progress, miss } = useRound();
  const now = useNow();
  const ride = (i: number) => {
    if (i !== rides.length) return miss('先借最低处的风。');
    const next = [...rides, now()];
    setRides(next);
    progress(next.length);
  };
  return { rides, ride };
}

// ---------- 部件 ----------

/** 远处不动的那张 */
function Backdrop() {
  const tree = useImage(A + 'tree.png'), grove = useImage(A + 'grove.png'), house = useImage(A + 'house.png');
  return <Paint draw={(g) => backdrop(g, { tree, grove, house })} />;
}

/** 压在最前面的那张 */
function Foreground() {
  const grove = useImage(A + 'grove.png');
  return <Paint z={5} draw={(g) => foreground(g, grove)} />;
}

/** 一阵风：没借走时是一道打卷的线，轮到它（lead）时更粗更深；借走以后只留下点不动的按钮 */
function Wind({ i, lead, used, onRide }: { i: number; lead: boolean; used: boolean; onRide: () => void }) {
  const [x, y] = WINDS[i];
  return (
    <>
      {!used && (
        <group position={[x, y, 1 + i * 0.1]}>
          <LivePaint box={[-34, -32, 82, 54]} draw={(g, t, still) => {
            const a = still ? 0 : Math.sin(t * 4 + i) * 5;
            g.beginPath();
            g.moveTo(-30, 8);
            g.bezierCurveTo(4, 11 + a, 43, -18, 24, -20);
            g.bezierCurveTo(11, -28, 8, -11, 23, -12);
            g.strokeStyle = lead ? '#714d63' : '#a17576';
            g.lineWidth = lead ? 3 : 1.5;
            g.stroke();
          }} />
        </group>
      )}
      <Target name={NAMES[i]} position={[x, y, 0]} width={82} height={59} disabled={used} onPress={onRide} />
    </>
  );
}

/** 放风筝的人：身子是画好的一张，牵线的手臂跟着线轻轻抬 */
function Flyer() {
  return (
    <group position={[454, 482, 2]}>
      <Paint box={[-34, -88, 68, 102]} draw={(g) => {
        oval(g, 0, 5, 31, 7, '#8b664458');
        line(g, [[-11, -25], [-11, 1], [-18, 8]], '#593d43', 7);
        line(g, [[6, -24], [11, 0], [18, 6]], '#714a48', 7);
        shape(g, [[-11, -57], [-22, -37], [-20, -20], [11, -20], [16, -42], [8, -58]], '#b46652', '#7d4c49', 1.5);
        shape(g, [[-9, -52], [5, -48], [13, -24], [-12, -25]], '#e69b70');
        oval(g, 0, -63, 14, 16, '#d59264');
        shape(g, [[-19, -62], [-15, -79], [2, -85], [14, -77], [15, -61]], '#644247');
        shape(g, [[-22, -62], [-3, -69], [24, -66], [14, -60], [-15, -57]], '#814f45');
      }} />
      <LivePaint box={[5, -70, 42, 32]} z={0.1} draw={(g, t, still) => {
        const bend = still ? 0 : Math.sin(t * 2) * 2;
        line(g, [[10, -45], [25, -45 + bend], [38, -59 + bend]], '#996350', 6);
        oval(g, 38, -60 + bend, 5, 5, '#d59767');
      }} />
    </group>
  );
}

/** 风筝：从 from 升到 to（since 是起升的时刻），到了就在那儿飘；尾巴每帧甩。线是一条两头跟着手和风筝走的细带子 */
function Kite({ from, to, since }: { from: Point; to: Point; since: number }) {
  const kite = useRef<Group>(null!), cord = useRef<BufferGeometry>(null!);
  const edge = useMemo(() => new Float32Array((SEGS + 1) * 6), []);
  useTick((t, still) => {
    const climb = still ? 1 : easeOut((t - since) / CLIMB);
    const x = lerp(from[0], to[0], climb) + (still ? 0 : Math.sin(t * 2) * 7);
    const y = lerp(from[1], to[1], climb) + (still ? 0 : Math.cos(t * 1.3) * 5);
    kite.current.position.set(x, y, 4);
    ribbon(pointsOnCurve(HAND, [(HAND[0] + x) / 2, (HAND[1] + y) / 2 + 43], [x, y + 9], SEGS), 1.8, edge);
    cord.current.attributes.position.needsUpdate = true;
  });
  return (
    <>
      <mesh position-z={3} frustumCulled={false}>
        <bufferGeometry ref={cord}>
          <bufferAttribute attach="attributes-position" args={[edge, 3]} />
          <bufferAttribute attach="index" args={[STRIP, 1]} />
        </bufferGeometry>
        <meshBasicMaterial color="#77595a" transparent opacity={0xd0 / 255} depthWrite={false} side={DoubleSide} />
      </mesh>
      <group ref={kite} position={[...GROUNDED, 4]}>
        <LivePaint box={[8, 9, 78, 73]} draw={(g, t, still) => {
          const tail = Array.from({ length: 13 }, (_, i): Point => [16 + i * 5, 21 + i * 4 + (still ? 0 : Math.sin(t * 7 - i * 0.55) * 6)]);
          line(g, tail, '#984849', 2.2);
          // 原版备了三种结的颜色，按它的取法实际只用到这一种
          for (const [i, [x, y]] of tail.entries()) if (i % 3 === 1) shape(g, [[x - 6, y - 3], [x + 5, y + 4], [x + 7, y - 2], [x - 6, y + 4]], '#af684f');
        }} />
        <Paint box={[-28, -26, 56, 57]} z={0.1} draw={(g) => {
          shape(g, [[-25, -4], [1, -23], [25, -2], [11, 28]], '#d99057', '#784b53', 2);
          shape(g, [[-25, -4], [1, -23], [11, 28]], '#b4494b');
          shape(g, [[-25, -4], [5, 4], [25, -2], [11, 28]], '#df9b6a');
          line(g, [[1, -21], [11, 26]], '#f5cca0', 1.8);
        }} />
      </group>
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { rides, ride } = useWinds();
  const next = rides.length;
  return (
    <Stage sky="#edccae">
      <Backdrop />
      <Flyer />
      <Kite from={perch(Math.max(0, next - 1))} to={perch(next)} since={rides.at(-1) ?? -Infinity} />
      <Foreground />
      {WINDS.map((_, i) => <Wind key={i} i={i} lead={i === next} used={i < next} onRide={() => ride(i)} />)}
    </Stage>
  );
}

export default {
  id: 'textured-wash',
  name: '肌理淡彩',
  kind: '2.5D',
  about: '暖色水彩、纸纹与远山。',
  title: '放风筝',
  hint: '从低到高借风，把风筝送上天。',
  win: '风筝飞高了！',
  goal: 3,
  tokens: {
    style: 'atmospheric-silhouette',
    palette: { sky: '#f2cdb0', surface: '#fff1d4', ink: '#443b42', accent: '#9d483d', 'on-accent': '#ffffff', danger: '#932f3e', success: '#526a51', mid: '#b17c7b', night: '#543e48', ground: '#cb9866' },
    type: { weight: 600, serif: true },
    radii: [21, 6],
    border: 1,
    shadow: '0 4px 0 #9d69445c',
  },
  css: `
#room { background: #edccae; }
#identity h1 { color: #5a3e47; }
#score { border-radius: 40px; }
#tools p { border-radius: 1px 24px 24px 16px; background: #ffefce; }
.target span { background: #ffebc7; border-color: #8c6b64; border-radius: 70% 50% 40% 45%; }
.ga-button { border-radius: 50rem; }
.ga-hud, .ga-toast { background-image: radial-gradient(ellipse at 5% 2%, #e3926650, transparent 58%); }
.ga-toast { border-radius: 5px 25px 25px 5px; }
`,
  Scene,
} satisfies Pack;
