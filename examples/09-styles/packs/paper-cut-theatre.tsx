// 剪纸立体剧场 ·「纸灯开场」：一格纸剧场，拿起工作台上的纸灯放进灯座，灯亮了，背后的折屏展开。
// 复刻自 Game-Anything 风格包 paper-cut-theatre 的示例场景（MIT）；小窗外的两棵树是 Kenney 的 CC0 素材。
import { DoubleSide } from 'three';
import type { Group, Mesh } from 'three';
import { useEffect, useRef, useState } from 'qi3d';
import { H, LivePaint, Paint, Stage, Target, W, lerp, rng, smooth, useImage, useNow, useRound, useSteps, useTick } from '../host/index.ts';
import { line, oval, rect, shape } from '../host/draw.ts';
import type { Box, G, MeshProps, Pack, Point } from '../host/index.ts';

const A = './assets/paper-cut-theatre/';
const palette = { sky: '#dbbd93', surface: '#f7e6c3', ink: '#382d31', accent: '#a1432f', 'on-accent': '#fff0cc', danger: '#863c43', success: '#4f6555', mid: '#796e7a', night: '#26242e', ground: '#b78961' };
const { sky, surface, ink, accent, danger, success, mid, night, ground } = palette;
const pale = palette['on-accent'];

const LIGHT: Point = [-0.6, -0.8]; // 光从左上来，纸边和影子都往右下错
const SEPARATION = 7, CUT = 2.4; // 两层纸隔多远；一张纸切边多厚
const FEET: Point[] = [[348, 466], [570, 410]]; // 纸人从哪走到哪
/** 台上的一件东西：手去抓的那一点、台面的高度、落脚的那条线 */
type Fixture = { grip: Point; surface: number; base: number };
const BENCH: Fixture = { grip: [412, 377], surface: 432, base: 470 };
const STAND: Fixture = { grip: [637, 327], surface: 382, base: 418 };
const HINGE: Point = [662, 334], CLOSED = [-0.35, -0.22], OPEN = [-1.18, 0.54], TRAVEL = 6; // 折屏的铰点、合拢和展开时两头的角度；灯座被灯压下去多少
const RADII = [137, 157, 176, 182, 176, 158, 137];
const PIGMENTS = [ground, sky, surface, pale, sky, ground];
const LIFT = { contact: 0.15, settle: 0.35 };
const DELIVERY = { walk: 0.48, contact: 0.64, settle: 0.96 };
// 这一场戏两个动作，各有一句提示；演着的时候不提示
const CUES = { pickup: '拿起工作台上的纸灯。', deliver: '把纸灯放入折叠灯座。' };

const between = (a: Point, b: Point, t: number): Point => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const offset = ([x, y]: Point, dx: number, dy: number): Point => [x + dx, y + dy];
const cast = (d: number): Point => [-LIGHT[0] * d, -LIGHT[1] * d];
const depth = (y: number) => y - 300; // 立着的纸片按落脚点排前后：脚越靠下越靠前

// ---------- 姿势 ----------

/** 演到第几个动作（0 还没动、1 拿灯、2 送灯）、它什么时刻开始的、是不是用键盘点的 */
type Act = { n: number; at: number; keyed: boolean };

/**
 * 这一刻的姿势：脚站哪、人多大、手和纸灯在哪、迈步和呼吸到哪、折屏开了几成。
 * act 是演到第几个动作（n：0 还没动、1 拿灯、2 送灯）和它开始的时刻（at）。
 */
function pose({ n, at }: Act, t: number, still: boolean) {
  const age = still && n ? Infinity : t - at;
  const walk = n === 2 ? smooth(age / DELIVERY.walk) : 0;
  const foot = between(FEET[0], FEET[1], walk);
  const scale = lerp(1, 0.89, walk);
  const resting = offset(foot, 34 * scale, -70 * scale);
  const holding = offset(foot, 48 * scale, -92 * scale);
  const swing = walk > 0 && walk < 1 ? Math.sin(walk * Math.PI * 8) : 0;
  const idle = still ? 0 : Math.sin(t * 2.06);
  let hand = offset(resting, 0, idle * 2), lantern = BENCH.grip, fold = 0;
  if (n === 1) {
    if (age < LIFT.contact) hand = between(resting, BENCH.grip, smooth(age / LIFT.contact));
    else lantern = hand = between(BENCH.grip, holding, smooth((age - LIFT.contact) / (LIFT.settle - LIFT.contact)));
  }
  if (n === 2) {
    if (age < DELIVERY.contact) {
      lantern = hand = between(holding, STAND.grip, smooth((age - DELIVERY.walk) / (DELIVERY.contact - DELIVERY.walk)));
    } else {
      fold = smooth((age - DELIVERY.contact) / (DELIVERY.settle - DELIVERY.contact));
      lantern = offset(STAND.grip, 0, fold * TRAVEL);
      hand = between(STAND.grip, resting, smooth((age - DELIVERY.contact) / 0.205));
    }
  }
  return { foot, scale, hand, lantern, swing, idle, fold };
}

// ---------- 画法 ----------

/** 一张纸：投下的影子、切边、纸面，三层沿着光错开。gap 是它离后面那张有多远 */
function sheet(g: G, points: readonly Point[], fill: string, gap = 1, edge = ground) {
  for (const [d, color] of [[gap * SEPARATION, ink + '32'], [CUT, edge], [0, fill]] as const) {
    const [dx, dy] = cast(d);
    shape(g, points.map((p) => offset(p, dx, dy)), color);
  }
}

/** 落脚的地方压一圈影子 */
function contact(g: G, x: number, y: number, rx: number) {
  oval(g, x - LIGHT[0] * 3, y - LIGHT[1] * 3, rx, rx * 0.2, ink + '35');
  oval(g, x, y, rx * 0.64, rx * 0.12, ink + '35');
}

function leaf(g: G, x: number, y: number, length: number, side: number, fill: string) {
  shape(g, [[x, y], [x + side * 4, y - length * 0.52], [x + length * side * 0.38, y - length], [x + side * length * 0.3, y - length * 0.28]], fill);
}

/** 把贴图印成一色的剪影 */
function print(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = 92;
  canvas.height = Math.round(92 * image.height / image.width);
  const g = canvas.getContext('2d')!;
  g.drawImage(image, 0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'source-in';
  rect(g, 0, 0, canvas.width, canvas.height, success);
  return canvas;
}

/** 不动的那一格：外框、后墙、两扇小窗、拱窗里的远山、四条地板、纸的颗粒 */
function backdrop(g: G, tree: HTMLCanvasElement, grove: HTMLCanvasElement) {
  rect(g, 0, 0, W, H, night);
  sheet(g, [[57, 70], [904, 70], [898, 518], [57, 518]], ground, 2, ink);
  sheet(g, [[84, 88], [874, 88], [867, 499], [90, 499]], sky, 1.4, accent);
  sheet(g, [[136, 101], [817, 101], [852, 394], [108, 394]], surface, 1.2);
  const wash = g.createLinearGradient(0, 105, 0, 390);
  wash.addColorStop(0, surface);
  wash.addColorStop(1, sky);
  shape(g, [[150, 105], [806, 105], [835, 392], [122, 392]], wash);
  // 后墙上开两扇小窗，透出更远的一层
  for (const [x, far] of [[287, tree], [355, grove]] as const) {
    const recess: Point[] = [[x, 278], [x, 204], [x + 8, 191], [x + 41, 191], [x + 49, 203], [x + 49, 278]];
    sheet(g, recess, sky, 1, ground);
    g.save();
    shape(g, recess);
    g.clip();
    rect(g, x, 248, 50, 31, surface);
    g.globalAlpha = 0.52;
    g.drawImage(far, x + 3, 222, 44, 56);
    g.restore();
    line(g, [[x + 24, 194], [x + 24, 278]], ground, 1.4);
    line(g, [[x, 278], [x + 49, 278]], ground, 2);
  }
  sheet(g, [[469, 365], [469, 179], [486, 157], [524, 136], [707, 136], [746, 156], [765, 181], [765, 365]], ground, 1.5, ink);
  sheet(g, [[480, 358], [480, 182], [499, 161], [527, 147], [704, 147], [735, 164], [753, 184], [753, 358]], mid, 1, ink);
  line(g, [[481, 357], [481, 187], [502, 164], [528, 149], [705, 149]], surface + '77', 2);
  line(g, [[485, 281], [751, 281]], ink + '48', 1);
  shape(g, [[491, 343], [547, 318], [590, 329], [651, 312], [748, 337], [748, 362], [488, 362]], success);
  shape(g, [[486, 359], [564, 340], [630, 346], [690, 336], [750, 355], [751, 364], [486, 364]], ink + '78');
  // 四条地板用同一个投影，越靠台口越宽
  for (const [y, bottom, fill] of [[365, 399, ground], [399, 439, sky], [439, 485, sky], [485, 520, ground]] as const) {
    const left = lerp(125, 68, (y - 365) / 155), right = W - left;
    sheet(g, [[left, y], [right, y], [right + 20, bottom], [left - 20, bottom]], fill, 0.55);
    line(g, [[left + 5, y + 2], [right - 5, y + 2]], surface + '70', 1.2);
  }
  for (const x of [195, 320, 456, 601, 745]) line(g, [[lerp(x, 480, 0.4), 366], [x, 521]], ink + '1a', 1);
  const noise = rng(606);
  for (let i = 0; i < 3700; i++) {
    const x = 86 + noise() * 788, y = 90 + noise() * 427;
    rect(g, x, y, 0.7 + noise() * 2.3, 0.5 + noise() * 0.65, i % 4 ? ink + '15' : pale + '44');
  }
}

function workbench(g: G) {
  const [x] = BENCH.grip, y = BENCH.surface, { base } = BENCH;
  contact(g, x, base - 3, 65);
  sheet(g, [[x - 49, y], [x + 45, y], [x + 42, base - 5], [x + 30, base - 8], [x + 28, y + 19], [x - 33, y + 19], [x - 36, base], [x - 49, base]], danger, 1, ink);
  sheet(g, [[x - 61, y + 6], [x + 56, y + 6], [x + 45, y - 6], [x - 47, y - 6]], ground, 0.58, ink);
  line(g, [[x - 57, y + 4], [x + 53, y + 4]], pale, 1.4);
  shape(g, [[x - 50, y + 7], [x - 35, y + 7], [x - 37, y + 22], [x - 46, y + 19]], sky);
  line(g, [[x - 48, y + 10], [x - 39, y + 10]], danger, 1.4);
}

/** 灯座：台面被压下 open 成，底不动，连杆另一头拴在折屏的铰点上 */
function cradle(g: G, open: number) {
  const [x] = STAND.grip, y = STAND.surface + open * TRAVEL, { base } = STAND;
  contact(g, x + 3, base - 2, 51);
  sheet(g, [[x - 38, y], [x + 41, y], [x + 33, base], [x - 28, base]], success, 0.85, ink);
  shape(g, [[x - 31, y + 4], [x - 9, base - 1], [x + 17, y + 4]], mid);
  shape(g, [[x + 17, y + 4], [x - 9, base - 1], [x + 34, base - 1]], ink);
  line(g, [[x - 31, y + 4], [x - 9, base - 1], [x + 17, y + 4]], sky, 1.1);
  // 台面上的六角印子和纸灯的底是同一刀
  sheet(g, [[x - 37, y - 13], [x + 32, y - 13], [x + 43, y - 1], [x + 24, y + 5], [x - 26, y + 5], [x - 41, y - 2]], sky, 0.55, ink);
  shape(g, [[x - 20, y - 3], [x - 11, y - 9], [x + 12, y - 9], [x + 23, y - 3], [x + 16, y + 3], [x - 17, y + 3]], ink + '76');
  line(g, [[x + 34, y + 9], [x + 49, y - 4], [HINGE[0] + 9, HINGE[1] + 12]], ground, 5);
  line(g, [[x + 32, y + 7], [x + 46, y - 5], [HINGE[0] + 7, HINGE[1] + 12]], pale, 1.35);
}

function lantern(g: G, lit: boolean) {
  line(g, [[-8, 14], [-8, 6], [-4, 0], [4, 0], [8, 6], [8, 14]], ink, 3.2);
  sheet(g, [[-14, 10], [13, 10], [22, 23], [20, 45], [12, 55], [-14, 55], [-23, 44], [-23, 24]], lit ? pale : accent, 0.55, ink);
  shape(g, [[-14, 13], [-4, 11], [-8, 26], [-8, 48], [-14, 53], [-22, 43], [-22, 24]], lit ? sky : danger);
  shape(g, [[10, 13], [15, 14], [21, 24], [19, 44], [11, 53], [7, 47], [9, 26]], lit ? sky : danger);
  line(g, [[-23, 26], [-7, 28], [8, 27], [21, 24]], pale + 'a0', 1.25);
  line(g, [[-22, 42], [-8, 45], [8, 45], [20, 42]], pale + 'a0', 1.25);
  line(g, [[-14, 53], [13, 53]], ink, 2);
}

function leg(g: G, fill: string) {
  shape(g, [[-9, -24], [6, -22], [6, -7], [14, -5], [17, 0], [-11, 1]], fill);
  line(g, [[-7, 0], [14, 0]], ground, 1.3);
}

// ---------- 玩法 ----------

/**
 * 演这一场：拿灯、送灯两个动作，点一下演一个，演的时候不接点按。
 *   act      演到第几个动作、什么时刻开始的、是不是用键盘点的
 *   offer    现在等人点的是哪一个（'pickup'、'deliver'），正演着或演完了就是 null
 *   seated   灯坐进灯座了；sinking 是灯座正被压下去的那一小会儿
 */
function usePlay() {
  const [act, setAct] = useState<Act>({ n: 0, at: 0, keyed: false });
  const { progress, hint } = useRound();
  const now = useNow();
  // 每个动作分两步：手碰到（提梁、灯座），然后落定
  const step = useSteps(act.n ? act.at : null, act.n === 2 ? [DELIVERY.contact, DELIVERY.settle] : [LIFT.contact, LIFT.settle]);
  const offer = act.n === 0 ? 'pickup' : act.n === 1 && step === 2 ? 'deliver' : null;
  const seated = act.n === 2 && step >= 1;
  const count = seated ? 2 : act.n === 2 || step >= 1 ? 1 : 0; // 手碰到提梁、灯碰到灯座的那一下才算数
  useEffect(() => { if (count) progress(count); }, [count]);
  useEffect(() => { hint(offer ? CUES[offer] : ''); }, [offer]);
  const perform = () => {
    setAct({ n: act.n + 1, at: now(), keyed: document.activeElement?.matches('.target:focus-visible') === true });
  };
  return { act, offer, seated, sinking: seated && step === 1, perform };
}

// ---------- 部件 ----------

/** 一片纯色的纸，四个角由 quad、stroke 每帧摆 */
const Flat = ({ color, opacity = 1, ...props }: { color: string; opacity?: number } & MeshProps) => (
  <mesh frustumCulled={false} {...props}>
    <planeGeometry />
    <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={DoubleSide} />
  </mesh>
);

/** 把平面的四个角依次摆到 a b c d；它的两个三角形共用 b–d 这条对角线 */
function quad(mesh: Mesh, a: Point, b: Point, c: Point, d: Point) {
  const at = mesh.geometry.attributes.position;
  at.setXY(0, ...a);
  at.setXY(1, ...b);
  at.setXY(3, ...c);
  at.setXY(2, ...d);
  at.needsUpdate = true;
}

/** 把平面摆成从 p 到 q、宽 width 的一道线 */
function stroke(mesh: Mesh, p: Point, q: Point, width: number) {
  const k = width / 2 / Math.hypot(q[0] - p[0], q[1] - p[1]);
  const nx = (p[1] - q[1]) * k, ny = (q[0] - p[0]) * k;
  quad(mesh, offset(p, nx, ny), offset(q, nx, ny), offset(q, -nx, -ny), offset(p, -nx, -ny));
}

/** 折屏第 i 道骨的梢头（相对铰点）：角度随 open 张开，展开后跟着呼吸微微晃 */
function rim(i: number, open: number, idle: number): Point {
  const a = lerp(lerp(CLOSED[0], OPEN[0], open), lerp(CLOSED[1], OPEN[1], open), i / 6);
  return [Math.sin(a) * RADII[i] + idle * open * Math.sin(i) * 0.7, -Math.cos(a) * RADII[i]];
}

/** 折屏的一片：从铰点出去的四边形，中间一道折缝。影子和切边是同一片沿着光错开 */
function Panel({ i, act }: { i: number; act: Act }) {
  const panel = useRef<Group>(null!);
  useTick((t, still) => {
    const { fold, idle } = pose(act, t, still);
    const a = rim(i, fold, idle), b = rim(i + 1, fold, idle);
    const ridge = offset(between(a, b, 0.53), -1, -5 * fold);
    const [shade, edge, face, crease, left, right] = panel.current.children as Mesh[]; // 下面那六片 <Flat>
    for (const paper of [shade, edge, face]) quad(paper, a, ridge, b, [0, 0]);
    stroke(crease, [0, 0], ridge, 1);
    stroke(left, a, ridge, 1.2);
    stroke(right, ridge, b, 1.2);
  });
  return (
    <group ref={panel} position-z={i}>
      <Flat color={ink} opacity={0x32 / 255} position={[...cast((0.4 + i * 0.11) * SEPARATION), 0]} />
      <Flat color={danger} position={[...cast(CUT), 0.1]} />
      <Flat color={PIGMENTS[i]} position-z={0.2} />
      <Flat color={ink} opacity={0x45 / 255} position-z={0.3} />
      <Flat color={surface} position-z={0.4} />
      <Flat color={surface} position-z={0.5} />
    </group>
  );
}

/** 折屏：六片纸收在铰点上，纸灯坐进灯座才展开 */
function Dawn({ act }: { act: Act }) {
  return (
    <group position={[...HINGE, 1]}>
      {PIGMENTS.map((_, i) => <Panel key={i} i={i} act={act} />)}
      <Paint box={[-13, -7, 36, 15]} z={6} draw={(g) => {
        shape(g, [[-12, 6], [-4, -6], [12, -6], [22, 7]], danger);
        oval(g, 2, 0, 2.4, 2.4, pale);
      }} />
    </group>
  );
}

/** 纸人：影子、两只脚、头各是一张，跟着姿势挪；身子和手臂每帧都在变形，是现画的一小块 */
function Actor({ act }: { act: Act }) {
  const body = useRef<Group>(null!), rear = useRef<Group>(null!), front = useRef<Group>(null!), head = useRef<Group>(null!), mouth = useRef<Mesh>(null!);
  useTick((t, still) => {
    const { foot, scale, swing, idle, fold } = pose(act, t, still);
    body.current.position.set(foot[0], foot[1], depth(foot[1]));
    body.current.scale.set(scale, scale, 1);
    rear.current.position.set(-14 - swing * 12, -Math.max(0, -swing) * 7, 0.2);
    front.current.position.set(15 + swing * 12, -Math.max(0, swing) * 7, 0.4);
    head.current.position.x = idle * 1.4 + fold * 4;
    stroke(mouth.current, [9, -125], [16, -125 - fold * 2], 1.4);
  });
  return (
    <group ref={body}>
      <Paint box={[-32, -6, 68, 16]} draw={(g) => contact(g, 0, 0, 32)} />
      <group ref={rear}><Paint box={[-12, -25, 30, 27]} draw={(g) => leg(g, ink)} /></group>
      <group ref={front}><Paint box={[-12, -25, 30, 27]} draw={(g) => leg(g, night)} /></group>
      <LivePaint box={[-34, -122, 132, 108]} z={0.6} draw={(g, t, still) => {
        const { foot, scale, hand, idle, fold } = pose(act, t, still);
        const shift = idle * 1.4 + fold * 4;
        sheet(g, [[-9 + shift, -118], [12 + shift, -120], [27, -106], [20, -69], [34, -25], [-25, -23], [-32, -34], [-17, -77], [-23, -103]], success, 0.9, ink);
        shape(g, [[2, -100], [21, -101], [20, -67], [33, -26], [-6, -26], [-14, -67]], danger);
        shape(g, [[-9, -60], [25, -63], [27, -52], [-9, -48]], ground);
        line(g, [[-21, -95], [-18, -76], [-27, -38]], sky, 1.4);
        const shoulder: Point = [17 + shift, -103], grip: Point = [(hand[0] - foot[0]) / scale, (hand[1] - foot[1]) / scale];
        const elbow = offset(between(shoulder, grip, 0.55), -5, 15);
        line(g, [shoulder, elbow, grip], ink, 14);
        line(g, [shoulder, elbow, grip], mid, 10);
        oval(g, elbow[0], elbow[1], 3, 3, ground);
        shape(g, [offset(grip, -9, -4), offset(grip, 3, -4), offset(grip, 8, 1), offset(grip, 3, 6), offset(grip, -8, 5)], sky, ink, 0.8);
      }} />
      <group ref={head} position-z={0.8}>
        <Paint box={[-25, -177, 56, 64]} draw={(g) => {
          sheet(g, [[-12, -148], [6, -153], [18, -145], [18, -139], [25, -132], [19, -129], [16, -120], [7, -117], [-6, -120], [-13, -130]], sky, 0.42, danger);
          sheet(g, [[-23, -144], [-19, -159], [-8, -170], [9, -175], [21, -165], [16, -157], [27, -151], [19, -147], [-7, -146], [-19, -133]], ink, 0.4, ground);
          line(g, [[-19, -151], [-4, -155], [21, -153]], ground, 2);
          oval(g, 13, -137, 2, 2.5, ink);
        }} />
        <Flat ref={mouth} color={danger} position-z={0.1} />
      </group>
    </group>
  );
}

/** 不动的那一格戏台；小窗外的两棵树印成一色的剪影 */
function Booth() {
  const tree = useImage(A + 'tree.png'), grove = useImage(A + 'grove.png');
  return <Paint draw={(g) => backdrop(g, print(tree), print(grove))} />;
}

/** 灯座：只在被压下去的那一小会儿（sinking）每帧重画，其余时候是一张画好的 */
function Cradle({ act, seated, sinking }: { act: Act; seated: boolean; sinking: boolean }) {
  const sheet: { box: Box; z: number } = { box: [586, 338, 112, 94], z: depth(STAND.base) };
  return sinking
    ? <LivePaint {...sheet} draw={(g, t, still) => cradle(g, pose(act, t, still).fold)} />
    : <Paint {...sheet} deps={[seated]} draw={(g) => cradle(g, seated ? 1 : 0)} />;
}

/** 纸灯：跟着手走，坐进灯座就亮 */
function Lantern({ act, lit }: { act: Act; lit: boolean }) {
  const at = useRef<Group>(null!);
  useTick((t, still) => {
    const [x, y] = pose(act, t, still).lantern;
    at.current.position.set(x, y, 200);
  });
  return <group ref={at}><Paint box={[-26, -4, 54, 64]} deps={[lit]} draw={(g) => lantern(g, lit)} /></group>;
}

/** 灯座的两个卡爪：压在灯的底边上，其余的灯身照样露着，跟着台面一起沉 */
function Prongs({ act }: { act: Act }) {
  const at = useRef<Group>(null!);
  useTick((t, still) => { at.current.position.y = STAND.surface + pose(act, t, still).fold * TRAVEL; });
  return (
    <group ref={at} position={[STAND.grip[0], STAND.surface, 201]}>
      <Paint box={[-22, -6, 44, 16]} draw={(g) => {
        for (const x of [-17, 14]) sheet(g, [[x - 3, 6], [x - 3, -2], [x + 3, -4], [x + 4, 5]], ground, 0.42, ink);
      }} />
    </group>
  );
}

/** 轮到点哪儿，哪儿上面悬一个上下点头的箭头 */
function Cue({ at: [x, y] }: { at: Point }) {
  const mark = useRef<Group>(null!);
  useTick((t, still) => { mark.current.position.y = y + (still ? 0 : Math.sin(t * 5) * 3); });
  return (
    <group ref={mark} position={[x, y, 202]}>
      <Paint box={[-13, -11, 26, 16]} draw={(g) => {
        g.lineCap = g.lineJoin = 'round';
        const arrow: Point[] = [[-8, -6], [0, 0], [8, -6]];
        line(g, arrow, pale, 7);
        line(g, arrow, accent, 3);
      }} />
    </group>
  );
}

const DRAPES: Record<number, Point[]> = {
  [-1]: [[0, 63], [207, 63], [193, 109], [161, 132], [168, 215], [141, 300], [155, 458], [188, 506], [0, 506]],
  1: [[W, 63], [753, 63], [770, 111], [800, 130], [790, 211], [815, 299], [805, 455], [772, 506], [W, 506]],
};

/** 台口的一幅幕（side：-1 左、1 右）：一张深色的纸，里沿贴六片叶子 */
function Curtain({ side }: { side: -1 | 1 }) {
  const left = side < 0;
  return (
    <Paint box={left ? [0, 55, 220, 465] : [745, 55, 215, 465]} z={left ? 300 : 301} draw={(g) => {
      sheet(g, DRAPES[side], ink, 1.8, danger);
      for (let i = 0; i < 6; i++) leaf(g, (left ? 143 : 817) + side * (i % 2 ? 21 : 5), 483 - i * 53, 40 + i * 2, -side, i % 2 ? mid : danger);
    }} />
  );
}

/** 台口上沿的横幅和下沿的台唇，压在所有东西前面 */
const Proscenium = () => (
  <>
    <Paint box={[0, 0, W, 76]} z={302} draw={(g) => {
      sheet(g, [[0, 0], [W, 0], [W, 61], [0, 61]], night, 0.95, danger);
      line(g, [[0, 66], [W, 66]], ground, 2);
      line(g, [[0, 73], [W, 73]], ground + '70', 1);
    }} />
    <Paint box={[0, 516, W, 44]} z={303} draw={(g) => {
      sheet(g, [[0, 518], [W, 518], [W, H], [0, H]], night, 0, ink);
      line(g, [[0, 520], [W, 520]], ground, 2);
      line(g, [[0, 542], [W, 542]], ground + '60', 1);
    }} />
  </>
);

// ---------- 场景 ----------

function Scene() {
  const { act, offer, seated, sinking, perform } = usePlay();
  return (
    <Stage sky={night}>
      <Booth />
      <Dawn act={act} />
      <Paint box={[346, 422, 136, 64]} z={depth(BENCH.base)} draw={workbench} />
      <Cradle act={act} seated={seated} sinking={sinking} />
      <Actor act={act} />
      <Lantern act={act} lit={seated} />
      {seated && <Prongs act={act} />}
      {offer === 'pickup' && <Cue key="pickup" at={[BENCH.grip[0], BENCH.grip[1] - 16]} />}
      {offer === 'deliver' && <Cue key="deliver" at={[STAND.grip[0], STAND.surface - 23]} />}
      <Curtain side={-1} />
      <Curtain side={1} />
      <Proscenium />
      {offer === 'pickup' && (
        <Target key="pickup" name="拿起纸灯" position={[BENCH.grip[0], BENCH.grip[1] + 21, 0]} width={66} height={96} text={false} onPress={perform} />
      )}
      {/* 用键盘点的人：灯座这颗按钮出来时把焦点接过去，不用再从头找 */}
      {offer === 'deliver' && (
        <Target key="deliver" name="把纸灯放入灯座" position={[STAND.grip[0], STAND.surface + 5, 0]} width={86} height={68} text={false} autoFocus={act.keyed} onPress={perform} />
      )}
    </Stage>
  );
}

export default {
  id: 'paper-cut-theatre',
  name: '剪纸立体剧场',
  kind: '2.5D',
  about: '浅景深舞台由纸切边、折缝和有明确落脚点的人物组成。把纸灯放进灯座，折屏便会展开。',
  title: '纸灯开场',
  hint: CUES.pickup,
  win: '纸戏开场',
  goal: 2,
  tokens: {
    style: 'paper-cut',
    palette,
    type: { weight: 600, serif: true },
    radii: [3, 2],
    border: 1,
    shadow: '2px 3px 0 #382d3159',
  },
  css: `
#room { background: var(--ga-night); }
#identity { justify-content: center; top: calc((100cqh - var(--stage-h)) / 2 + var(--stage-h) * 0.035); }
#identity h1 { color: var(--ga-surface); font-size: clamp(22px, 4cqw, 36px); line-height: 1; text-align: center; }
#score { display: none; }
#tools { inset: auto 5% 10px; }
#tools #hint { max-width: 100%; font-size: 16px; line-height: 1.2; }
#tools #hint:empty { display: none; }
#restart { flex: none; font-size: 13px; }
#result {
  inset: auto auto calc((100cqh - var(--stage-h)) / 2 + var(--stage-h) * 0.045) 50%; max-width: calc(100% - 32px);
  font-size: 22px; padding: 5px 16px; color: var(--ga-surface); background: var(--ga-ink);
}
#result:not([hidden]) { animation-duration: 150ms; }
.target:focus-visible { outline: 3px solid var(--ga-on-accent); box-shadow: 0 0 0 5px var(--ga-ink); }
.ga-button, .ga-toast { border-block-end: calc(2 * var(--ga-border)) solid var(--ga-ink); }
.ga-hud { box-shadow: none; }
`,
  Scene,
} satisfies Pack;
