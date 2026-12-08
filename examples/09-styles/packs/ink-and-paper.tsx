// 墨线与纸 ·「河岸盖印」：远山、河岸和芦苇是一张纸上的墨，点三枚印章，朱印落到右下的记录上。
// 复刻自 Game-Anything 风格包 ink-and-paper 的示例场景（MIT）；小人、手杖、推车是 Kenney 的 CC0 素材。
import type { Group, Mesh } from 'three';
import { useRef, useState } from 'qi3d';
import { H, LivePaint, Paint, Sprite, Stage, Target, W, easeOut, rng, useImage, useNow, useRound, useTick } from '../host/index.ts';
import { line, oval, rect, shape } from '../host/draw.ts';
import type { G, Pack } from '../host/index.ts';

const A = './assets/ink-and-paper/';
const PADS = [[228, 295], [457, 242], [638, 299]];
const NAMES = ['芦苇印', '鱼印', '月印'];
const INK = '#343c33', RED = '#9c3c2c';
const HOME = 165; // 守河人一开始朝着的地方（x）

// ---------- 画法 ----------

/** 三枚印的图样：芦苇、鱼、月 */
function glyph(g: G, i: number, x: number, y: number, scale = 1, color = INK) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.lineCap = 'round';
  if (i === 0) {
    for (let n = 0; n < 5; n++) {
      line(g, [[n * 6 - 13, 18], [n * 6 - 18, -4], [n * 5 - 24, -24 + n * 2]], color, 2.5);
      oval(g, n * 5 - 24, -25 + n * 2, 2.8, 7, color, null, 1, -0.35);
    }
  } else if (i === 1) {
    shape(g, [[-20, 1], [-4, -10], [13, -9], [23, 0], [9, 11], [-7, 9], [-20, 1], [-26, 9], [-24, -8]], color);
    oval(g, 12, -2, 1.9, 1.9, '#e7d4ad');
    line(g, [[-6, -4], [2, 0], [-5, 5]], '#e7d4ad', 1);
  } else {
    g.beginPath();
    g.arc(-2, 0, 18, Math.PI * -0.55, Math.PI * 1.2, true);
    g.quadraticCurveTo(22, 13, -2, -18);
    g.fillStyle = color;
    g.fill();
  }
  g.restore();
}

function ridge(g: G, points: readonly number[], color: string) {
  g.beginPath();
  g.moveTo(0, points[0]);
  for (let i = 1; i < points.length; i++) g.quadraticCurveTo((i - 0.5) * 120, points[i - 1], i * 120, points[i]);
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

/** 不动的那张纸：淡彩底、三层远山、河岸、纸纤维、芦苇、三块印石、记录纸、推车 */
function backdrop(g: G, cart: HTMLImageElement) {
  const wash = g.createLinearGradient(0, 0, 0, H);
  wash.addColorStop(0, '#f4e8c6');
  wash.addColorStop(0.58, '#e7d3a5');
  wash.addColorStop(1, '#b39a65');
  rect(g, 0, 0, W, H, wash);
  oval(g, 768, 123, 72, 72, '#b95d3d70');
  ridge(g, [219, 144, 181, 98, 181, 136, 192, 116, 202], '#88938164');
  ridge(g, [244, 174, 202, 150, 230, 198, 234, 147, 204], '#52675a72');
  ridge(g, [331, 240, 219, 268, 254, 304, 224, 201, 262], '#53675c');
  shape(g, [[0, 304], [149, 286], [277, 301], [397, 270], [531, 286], [742, 262], [960, 277], [960, 560], [0, 560]], '#a0a28b');
  shape(g, [[0, 327], [178, 307], [313, 331], [483, 311], [619, 335], [759, 304], [960, 295], [960, 560], [0, 560]], '#b8b99c');
  shape(g, [[0, 386], [179, 360], [285, 391], [451, 380], [585, 422], [741, 376], [960, 352], [960, 560], [0, 560]], '#c6b88e');
  shape(g, [[0, 407], [146, 387], [311, 444], [467, 424], [588, 464], [752, 431], [960, 397], [960, 560], [0, 560]], '#866d4f');
  const r = rng(196);
  for (let i = 0; i < 15000; i++) {
    const x = r() * W, y = r() * H;
    rect(g, x, y, 0.7 + r() * 1.8, 0.35 + r() * 0.8, i % 6 ? '#754c2910' : '#fdf1cc36');
  }
  for (let i = 0; i < 210; i++) {
    const x = r() * W, y = 274 + r() * 196, w = 6 + r() * 86;
    line(g, [[x, y], [x + w * 0.65, y - 1], [x + w, y]], y > 399 ? '#d0b77d48' : '#f7ebbb55', 0.5 + r() * 2);
  }
  for (let i = 0; i < 58; i++) {
    const x = r() * W, y = 418 + r() * 134;
    if (x > 630 && x < 915 && y < 530) continue; // 记录纸那一块不长芦苇
    const sway = (r() - 0.5) * 27, l = 23 + r() * 79;
    line(g, [[x, y], [x + sway * 0.3, y - l * 0.62], [x + sway, y - l]], i % 3 ? '#434c3d99' : '#67513d', 1 + r() * 2);
    if (i % 3 === 0) oval(g, x + sway, y - l + 5, 2.9, 10, '#4c503d', null, 1, sway / 62);
  }
  for (const [i, [x, y]] of PADS.entries()) {
    oval(g, x + 4, y + 5, 37, 21, '#5e655f63');
    shape(g, [[x - 28, y + 7], [x - 24, y - 17], [x - 4, y - 23], [x + 25, y - 16], [x + 33, y + 4], [x + 19, y + 14], [x - 7, y + 17]], '#ded0a7', INK, 1.2);
    glyph(g, i, x, y - 3, 0.76);
  }
  shape(g, [[615, 365], [935, 345], [921, 471], [620, 496]], '#68573d77');
  shape(g, [[610, 361], [930, 340], [916, 465], [616, 490]], '#ead6aa', INK, 1.2);
  line(g, [[634, 384], [909, 366]], '#856946', 1.2);
  line(g, [[631, 456], [899, 434]], '#856946', 1.2);
  g.drawImage(cart, 36, 346, 104, 86);
}

// ---------- 玩法 ----------

/** 一枚印：盖的是第几块印石、第几秒盖的 */
type Stamp = { pad: number; at: number };

/** 盖印：按先后记下盖的是哪一枚、第几秒盖的 */
function useSeals() {
  const [stamps, setStamps] = useState<Stamp[]>([]);
  const { progress } = useRound();
  const now = useNow();
  const stamp = (pad: number) => {
    const next = [...stamps, { pad, at: now() }];
    setStamps(next);
    progress(next.length);
  };
  return { stamps, stamp };
}

// ---------- 部件 ----------

/** 不动的那张纸 */
function Paper() {
  const cart = useImage(A + 'cart.png');
  return <Paint draw={(g) => backdrop(g, cart)} />;
}

/** 记录纸上的一枚朱印：三枚排成一行，各歪一点 */
function Seal({ pad }: { pad: number }) {
  return (
    <group position={[674 + pad * 87, 424 - pad * 6, 2]} rotation-z={(pad - 1) * 0.105}>
      <Paint box={[-28, -28, 56, 54]} draw={(g) => {
        g.strokeStyle = RED;
        g.lineWidth = 3;
        g.strokeRect(-25, -25, 50, 48);
        glyph(g, pad, 0, -1, 0.74, RED);
      }} />
    </group>
  );
}

/** 拿手杖的那只手平时轻轻晃多少 */
const sway = (t: number, still: boolean) => (still ? 0 : Math.sin(t * 2.6) * 3);

/** 守河人：身子是画出来的一张，头是贴图；每盖一枚印（last）就朝那块印石挪过去，手和手杖平时轻轻晃 */
function Keeper({ last }: { last?: Stamp }) {
  const body = useRef<Group>(null!), staff = useRef<Group>(null!);
  const head = useImage(A + 'keeper.png');
  const toward = last ? PADS[last.pad][0] : HOME;
  useTick((t, still) => {
    const settle = still || !last ? 1 : easeOut((t - last.at) / 0.4);
    body.current.position.x = 185 + (toward - 185) * 0.53 * settle;
    staff.current.position.x = sway(t, still);
  });
  return (
    <group ref={body} position={[174, 414, 3]}>
      <Paint box={[-42, -94, 76, 108]} draw={(g) => {
        oval(g, 1, 5, 28, 6, '#715a4033');
        shape(g, [[-16, -61], [-38, -13], [-20, 0], [17, -3], [20, -22], [7, -59]], '#46534a', INK, 2);
        shape(g, [[-16, -58], [-30, -17], [-12, -21], [8, -49]], '#768071');
        shape(g, [[-12, -33], [-1, -13], [15, -7], [18, -31]], '#ab5740');
        g.drawImage(head, -22, -86, 34, 34);
        shape(g, [[-31, -77], [-13, -91], [7, -88], [25, -76], [11, -72], [-24, -72]], '#5a5741', INK, 2);
      }} />
      <LivePaint box={[12, -42, 40, 24]} z={0.1} draw={(g, t, still) => line(g, [[17, -36], [32, -24], [42 + sway(t, still), -33]], INK, 3)} />
      <group ref={staff}><Sprite src={A + 'staff.png'} box={[26, -51, 27, 49]} z={0.2} /></group>
    </group>
  );
}

/** 印落下时在印石上晕开的一圈朱色 */
function Bloom({ pad, at }: Stamp) {
  const [x, y] = PADS[pad];
  return (
    <group position={[x, y, 4]}>
      <LivePaint box={[-90, -46, 180, 92]} draw={(g, t, still) => {
        const age = t - at;
        if (still || age < 0 || age >= 0.65) return;
        oval(g, 0, 0, 43 + age * 67, 20 + age * 36, null, `rgba(158,58,44,${1 - age / 0.65})`, 2);
      }} />
    </group>
  );
}

/** 河面上一道往右漂的水光 */
function Ripple({ i }: { i: number }) {
  const mark = useRef<Mesh>(null!);
  useTick((t, still) => {
    mark.current.visible = !still;
    mark.current.position.x = (t * (12 + i * 2) + i * 147) % W + 11.5;
  });
  return (
    <mesh ref={mark} position={[0, 320.5 + i * 9, 5]} rotation-z={-Math.atan(1 / 23)}>
      <planeGeometry args={[23, 1.6]} />
      <meshBasicMaterial color="#ece0b1" transparent opacity={0x6b / 255} depthWrite={false} />
    </mesh>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { stamps, stamp } = useSeals();
  const last = stamps.at(-1);
  return (
    <Stage sky="#e6d2a9">
      <Paper />
      {stamps.map(({ pad }) => <Seal key={pad} pad={pad} />)}
      <Keeper last={last} />
      {last && <Bloom key={last.pad} {...last} />}
      {Array.from({ length: 7 }, (_, i) => <Ripple key={i} i={i} />)}
      {PADS.map(([x, y], pad) => (
        <Target key={pad} name={NAMES[pad]} position={[x, y, 0]} width={77} height={61} disabled={stamps.some((s) => s.pad === pad)} onPress={() => stamp(pad)} />
      ))}
    </Stage>
  );
}

export default {
  id: 'ink-and-paper',
  name: '墨线与纸',
  kind: '2.5D',
  about: '纸纤维上的枯笔与朱印。',
  title: '河岸盖印',
  hint: '点三枚印章，完成河岸记录。',
  win: '河岸记录完成',
  goal: 3,
  tokens: {
    style: 'ink-wash',
    palette: { sky: '#e3d0a6', surface: '#f5e6c5', ink: '#2e3532', accent: '#9e3b2b', 'on-accent': '#ffffff', danger: '#9e3b2b', success: '#50654c', mid: '#798d7a', night: '#353d35', ground: '#d9c296' },
    type: { weight: 600, serif: true },
    radii: [2, 2],
    border: 1,
    shadow: '3px 3px 0 #89674466',
  },
  css: `
#room { background: #e6d2a9; }
#identity h1 { font-style: italic; letter-spacing: -.028em; }
#identity h1::first-letter { color: var(--ga-accent); }
#tools p { border-block-end: 1px solid var(--ga-ink); }
.target span { border-width: 0 0 2px; }
.ga-button { border-radius: 2px 5px 1px 3px; }
.ga-hud { border-inline: 0; box-shadow: none; }
.ga-toast { border: 3px double var(--ga-accent); }
`,
  Scene,
} satisfies Pack;
