// 粗粒 8-bit 像素 ·「灯果小径」：十种颜色的暮色果园，小车沿轨道采两颗灯果，第一颗抬起闸门，采齐了才能开上灯台。
// 复刻自 Game-Anything 风格包 chunky-8bit 的示例场景（MIT）；图集是 Kenney 的 CC0 素材。
import type { Group } from 'three';
import { useEffect, useMemo, useReducer, useRef, useThree } from 'qi3d';
import type { PointerEvent3D, QiNode } from 'qi3d';
import { useCursor, useHover } from 'qi3d/kit';
import { H, Pixels, Stage, Target, W, useEvent, useImage, useNow, useRound, useStill, useTick } from '../host/index.ts';
import { rect } from '../host/draw.ts';
import type { G, GroupProps, Pack, Vec3 } from '../host/index.ts';

const A = './assets/chunky-8bit/';
const P = { sky: '#557A76', surface: '#F5DEA5', ink: '#182626', accent: '#8C472E', 'on-accent': '#FFF1CC', danger: '#E18167', success: '#8BC49A', mid: '#365854', night: '#263837', ground: '#BB834C' };
const WIDTH = 160, NARROW = 144, HEIGHT = 96; // 源画面的像素数；窄到放不下两倍时少看两格
const TILE = 8, CEL = 16, COLUMNS = 36, FLOOR = 72;
const START = 3, GATE = 12, RELAY = 32, CROPS = [7, 22], ALL_FRUIT = 3;
const STEP_MS = 112, PACE_MS = 136; // 迈一格用多久；点小径连着走时两步隔多久
const GLYPHS = { fruit: 41, lamp: 53, gate: 81, sprig: 13 };
const POSES = [321, 322, 323]; // 站定、迈步的前一半、后一半
const WORDS: Partial<Record<Outcome, string>> = {
  'gate-open': '采到第一颗，闸门升起了。', picked: '两颗已采齐。向右走到灯台。',
  blocked: '闸门落着。先采左边的灯果。', 'relay-closed': '灯台还缺灯果。',
  empty: '走到灯果下方再采。', edge: '小径到头了。', delivered: '灯台亮了！',
};
const WRONG: Outcome[] = ['blocked', 'relay-closed', 'edge', 'empty'];
const KEYS: Partial<Record<string, Action>> = { ArrowLeft: 'left', ArrowRight: 'right', ' ': 'pick' };

// ---------- 规则 ----------

type Role = keyof typeof P;
type Action = 'left' | 'right' | 'pick';
/** 上一下发生了什么 */
type Outcome = 'ready' | 'move' | 'gate-open' | 'picked' | 'blocked' | 'relay-closed' | 'empty' | 'edge' | 'delivered';
/** 局面：车在第几格、朝哪边、采了哪几颗（按位）、到没到灯台、上一下发生了什么、发生在第几格 */
type Orchard = { tile: number; facing: number; cropMask: number; won: boolean; event: Outcome; object: number };
/** 源画面上的一个像素 */
type Pixel = { x: number; y: number };
/** 点小径后要去的地方：走到第几格，到了要不要采 */
type Goal = { tile: number; pick: boolean };

const footX = (tile: number) => tile * TILE + TILE / 2;
const held = (state: Orchard, i: number) => Boolean(state.cropMask & (1 << i));
const cameraX = (foot: number, cols: number) => Math.max(0, Math.min(COLUMNS * TILE - cols, Math.round(foot - cols / 2)));
const OPENING: Orchard = { tile: START, facing: 1, cropMask: 0, won: false, event: 'ready', object: START };

/** 规则：走一格或采一下，返回新的局面；event 记这一下发生了什么 */
function orchardAction(state: Orchard, action: Action): Orchard {
  if (state.won) return state;
  if (action === 'pick') {
    const crop = CROPS.indexOf(state.tile);
    if (crop < 0 || held(state, crop)) return { ...state, event: 'empty', object: state.tile };
    return { ...state, cropMask: state.cropMask | (1 << crop), event: crop === 0 ? 'gate-open' : 'picked', object: state.tile };
  }
  const facing = action === 'left' ? -1 : 1;
  const next = state.tile + facing;
  if (next < 0 || next >= COLUMNS) return { ...state, facing, event: 'edge', object: state.tile };
  if (next === GATE && !held(state, 0)) return { ...state, facing, event: 'blocked', object: GATE };
  if (next === RELAY && state.cropMask !== ALL_FRUIT) return { ...state, facing, event: 'relay-closed', object: RELAY };
  const won = next === RELAY;
  return { ...state, tile: next, facing, won, event: won ? 'delivered' : 'move', object: next };
}

/** 点在小径上的哪里：点中还挂着的果子就走过去采，否则只走到那一格 */
function orchardTarget(point: Pixel, state: Orchard): Goal | null {
  if (point.y < 42 || point.y >= FLOOR + TILE) return null;
  const crop = CROPS.findIndex((tile, i) => !held(state, i) && Math.abs(footX(tile) - point.x) <= TILE && point.y < 63);
  if (crop >= 0) return { tile: CROPS[crop], pick: true };
  return { tile: Math.floor(point.x / TILE), pick: false };
}

// ---------- 这一趟 ----------
// walk 记着这一趟走成什么样：
//   state     规则里的局面（orchardAction 的结果）
//   from、at  这一步是从画面上哪个位置、什么时刻迈出去的，画面照它补间
//   goal      点了小径之后要走去的那一格（{ tile, pick }），没有就是 null

type Walk = { state: Orchard; from: number; at: number; goal: Goal | null };
type Command = { t: number; still: boolean } & ({ type: 'press'; action: Action } | { type: 'head'; point: Pixel } | { type: 'stride' });

const PARKED: Walk = { state: OPENING, from: footX(START), at: -Infinity, goal: null };

/** 这一刻小车的脚在哪（源像素）、是不是正迈着步、迈了多少毫秒 */
function footAt({ state, from, at }: Walk, t: number, still: boolean) {
  const target = footX(state.tile), ms = (t - at) * 1000;
  const moving = !still && state.event === 'move' && ms < STEP_MS;
  return { foot: moving ? Math.round(from + (target - from) * (Math.floor(ms / 16) * 16 / STEP_MS)) : target, moving, ms };
}

/** 照规则动一下。走到一半又动：从画面上那只脚的位置接着走 */
function step(walk: Walk, action: Action, t: number, still: boolean): Walk {
  const state = orchardAction(walk.state, action);
  return state === walk.state ? walk : { ...walk, state, from: footAt(walk, t, still).foot, at: t };
}

/** 朝要去的那一格再走一步；到了就停下（要采的话采一下），被挡住也停下 */
function stride(walk: Walk, { tile, pick }: Goal, t: number, still: boolean): Walk {
  if (tile === walk.state.tile) return { ...(pick ? step(walk, 'pick', t, still) : walk), goal: null };
  const next = step(walk, tile < walk.state.tile ? 'left' : 'right', t, still);
  return next.state.event === 'move' ? next : { ...next, goal: null };
}

/**
 * 三种指令，都带着发生的时刻 t 和"减少动效"的开关 still：
 *   press   按了一下方向或采摘（action），手动的一步会打断正在走的那一趟
 *   head    点了小径上的一点（point，源像素），从这儿一步一步走过去
 *   stride  隔了一步的工夫，接着走下一步
 */
function drive(walk: Walk, command: Command): Walk {
  if (walk.state.won) return walk;
  const { t, still } = command;
  if (command.type === 'press') return step({ ...walk, goal: null }, command.action, t, still);
  if (command.type === 'head') {
    const goal = orchardTarget(command.point, walk.state);
    return goal ? stride({ ...walk, goal }, goal, t, still) : { ...walk, goal: null };
  }
  return walk.goal ? stride(walk, walk.goal, t, still) : walk;
}

// ---------- 画法 ----------

const box = (g: G, x: number, y: number, w: number, h: number, role: Role) => rect(g, x, y, w, h, P[role]);

/** 图集是黑底白形：把白的地方变成遮罩 */
function mask(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const g = canvas.getContext('2d')!;
  g.drawImage(image, 0, 0);
  const rgba = g.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < rgba.data.length; i += 4) rgba.data[i + 3] = rgba.data[i];
  g.putImageData(rgba, 0, 0);
  return canvas;
}

/** 图集里的一格染成色板里的一种颜色盖上去；x 是这一格的中线，flip 时左右翻过来 */
function glyph(g: G, atlas: HTMLCanvasElement, id: number, x: number, y: number, role: Role, flip = false) {
  const cel = document.createElement('canvas');
  cel.width = cel.height = CEL;
  const c = cel.getContext('2d')!;
  c.drawImage(atlas, id % 20 * CEL, Math.floor(id / 20) * CEL, CEL, CEL, 0, 0, CEL, CEL);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = P[role];
  c.fillRect(0, 0, CEL, CEL);
  g.save();
  g.translate(flip ? x + CEL / 2 : x - CEL / 2, y);
  g.scale(flip ? -1 : 1, 1);
  g.drawImage(cel, 0, 0);
  g.restore();
}

/** 远处：落日和一排台地 */
function far(g: G) {
  box(g, 106, 13, 22, 24, 'ground');
  box(g, 102, 18, 30, 14, 'ground');
  box(g, 109, 13, 16, 12, 'surface');
  box(g, 105, 18, 24, 7, 'surface');
  for (let x = 0; x < 224; x += TILE) {
    const y = 37 + Math.floor(Math.abs((x + 21) % 63 - 31) / 3);
    box(g, x, y, TILE, FLOOR - y, 'mid');
  }
}

/** 小径：每三格一棵树，脚下是轨道和枕木 */
function rail(g: G) {
  for (let tile = 0; tile < COLUMNS; tile++) {
    const x = tile * TILE;
    if (tile % 3 === 0) {
      const y = 46 + (tile % 5);
      box(g, x + 3, y + 1, 2, FLOOR - y, 'night');
      box(g, x - 2, y - 1, 12, 8, 'night');
      box(g, x, y - 4, 8, 3, 'night');
      box(g, x, y - 1, 5, 2, 'mid');
    }
    box(g, x, FLOOR, TILE, HEIGHT - FLOOR, 'night');
    box(g, x, FLOOR, TILE, 2, 'ground');
    box(g, x + 1, FLOOR + 2, TILE - 2, 4, 'mid');
    box(g, x + (tile % 3), 84 + tile % 3 * 2, 4, 1, 'mid');
  }
}

// ---------- 玩法 ----------

/** 开小车：按钮、键盘（← → 和空格）、点小径三种开法；每一步换一句话，果子和灯台计进这一局 */
function useDrive() {
  const [walk, dispatch] = useReducer(drive, PARKED);
  const { progress, notice } = useRound();
  const now = useNow(), still = useStill();
  const press = (action: Action) => dispatch({ type: 'press', action, t: now(), still });
  const head = (point: Pixel) => dispatch({ type: 'head', point, t: now(), still });

  useTick((t) => {
    if (walk.goal && (t - walk.at) * 1000 >= PACE_MS) dispatch({ type: 'stride', t, still });
  });
  useEvent(document, 'keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const action = KEYS[event.key];
    // 焦点在按钮上时空格归那个按钮
    if (!action || (action === 'pick' && event.target instanceof HTMLButtonElement) || walk.state.won) return;
    event.preventDefault();
    // 按住不放：一步迈完才接下一步，采摘不连发
    if (!event.repeat || (action !== 'pick' && (now() - walk.at) * 1000 >= STEP_MS)) press(action);
  });

  const { state } = walk;
  // 原作每一步换一句话，留到下一步才收，口气有对有错
  useEffect(() => {
    if (state.event !== 'ready') notice(WORDS[state.event], WRONG.includes(state.event) ? 'danger' : 'success');
  }, [state]);
  // 计数只数果子（两颗），开上灯台才算完成，所以这一局的 goal 是 3
  const count = state.won ? 3 : state.cropMask === ALL_FRUIT ? 2 : state.cropMask ? 1 : 0;
  useEffect(() => { if (count) progress(count); }, [count]);
  return { walk, press, head };
}

/** 图集：一张黑底白形的图，取出来当遮罩用。没加载完会挂起 */
function useAtlas() {
  const image = useImage(A + 'orchard-atlas.png');
  return useMemo(() => mask(image), [image]);
}

/**
 * 照原作只按整数倍放大：一个源像素正好占 n 个设备像素，画面四边也落在整像素上。
 * 返回这一屏看得见几列源像素（cols）、一个源像素是几个 CSS 像素（px），和把源像素摆上舞台的 position、scale。
 */
function useRaster(): { cols: number; px: number; position: Vec3; scale: Vec3 } {
  const { size, gl } = useThree();
  const dpr = gl.getPixelRatio(), wide = size.width * dpr, tall = size.height * dpr;
  const cols = wide < 2 * WIDTH ? NARROW : WIDTH;
  // shortcut: 连一倍都放不下时照一倍画、会被裁掉（原作是把画面整张收起来），要支持那么小的窗口再改
  const n = Math.max(1, Math.floor(Math.min(wide / cols, tall / HEIGHT)));
  const unit = tall / H; // 一个舞台单位占几个设备像素
  const left = Math.floor((wide - cols * n) / 2), top = Math.floor((tall - HEIGHT * n) / 2);
  return {
    cols,
    px: n / dpr,
    position: [W / 2 + (left - wide / 2) / unit, H / 2 + (top - tall / 2) / unit, 0],
    scale: [n / unit, n / unit, 1],
  };
}

// ---------- 部件 ----------

/** 一块纯色，左上角在 at */
const Flat = ({ at: [x, y, z = 0], size: [w, h], role }: { at: [x: number, y: number, z?: number]; size: [w: number, h: number]; role: Role }) => (
  <mesh position={[x + w / 2, y + h / 2, z]}><planeGeometry args={[w, h]} /><meshBasicMaterial color={P[role]} /></mesh>
);

/** 闸门：两根柱子一道横梁，横杆落着挡路、抬起放行；撞上去时左边多三道短线 */
function Gate({ atlas, open, bumped }: { atlas: HTMLCanvasElement; open: boolean; bumped: boolean }) {
  const x = footX(GATE);
  return (
    <>
      <Pixels z={1} box={[x - 12, 31, 24, 41]} deps={[open]} draw={(g) => {
        box(g, x - 10, 33, 3, FLOOR - 33, 'ink');
        box(g, x + 7, 33, 3, FLOOR - 33, 'ink');
        box(g, x - 12, 31, 24, 3, 'surface');
        box(g, x - 11, open ? 35 : 59, 22, 4, open ? 'success' : 'danger');
        glyph(g, atlas, GLYPHS.gate, x, open ? 34 : 56, open ? 'success' : 'surface');
      }} />
      {bumped && (
        <Pixels z={1.1} box={[x - 16, 54, 6, 10]} draw={(g) => {
          box(g, x - 13, 54, 3, 2, 'danger');
          box(g, x - 16, 58, 3, 2, 'danger');
          box(g, x - 13, 62, 3, 2, 'danger');
        }} />
      )}
    </>
  );
}

/** 一株灯果：盆、茎、枝叶一直在；果子采走后只剩空枝，刚采下的那一下迸三点亮光 */
function Crop({ atlas, tile, picked, fresh }: { atlas: HTMLCanvasElement; tile: number; picked: boolean; fresh: boolean }) {
  const x = footX(tile);
  return (
    <>
      <Pixels z={2} box={[x - 8, 52, 16, 20]} draw={(g) => {
        box(g, x - 6, 67, 12, 5, 'accent');
        box(g, x, 59, 2, 9, 'success');
        glyph(g, atlas, GLYPHS.sprig, x, 52, 'success');
      }} />
      {!picked && (
        <Pixels z={2.1} box={[x - 8, 45, 16, 16]} draw={(g) => {
          glyph(g, atlas, GLYPHS.fruit, x, 45, 'on-accent');
          box(g, x - 1, 48, 2, 2, 'ground');
        }} />
      )}
      {fresh && (
        <Pixels z={2.1} box={[x - 5, 42, 11, 9]} draw={(g) => {
          box(g, x - 5, 49, 2, 2, 'on-accent');
          box(g, x + 4, 45, 2, 2, 'on-accent');
          box(g, x, 42, 2, 2, 'on-accent');
        }} />
      )}
    </>
  );
}

/** 灯台：两个槽记着采到几颗；没采齐就上来，槽下亮一道红；点亮后灯罩变亮，往上打一束光 */
function Relay({ atlas, state }: { atlas: HTMLCanvasElement; state: Orchard }) {
  const x = footX(RELAY);
  return (
    <>
      <Pixels z={3} box={[x - 10, 37, 20, 35]} deps={[state.cropMask, state.won]} draw={(g) => {
        box(g, x - 8, 49, 16, 23, 'ink');
        box(g, x - 10, 66, 20, 6, 'ground');
        glyph(g, atlas, GLYPHS.lamp, x, 37, state.won ? 'on-accent' : 'ground');
        for (let i = 0; i < 2; i++) box(g, x - 5 + i * 7, 54, 3, 5, held(state, i) ? 'on-accent' : 'mid');
      }} />
      {state.event === 'relay-closed' && <Flat at={[x - 7, 60, 3.1]} size={[14, 2]} role="danger" />}
      {state.won && (
        <Pixels z={3.1} box={[x - 11, 14, 22, 22]} draw={(g) => {
          box(g, x - 1, 14, 2, 22, 'success');
          box(g, x - 5, 20, 10, 3, 'success');
          box(g, x - 11, 26, 4, 3, 'surface');
          box(g, x + 7, 26, 4, 3, 'surface');
        }} />
      )}
    </>
  );
}

/** 跟着镜头横着卷的一层；rate 是它走镜头的几分之一（远景走得慢） */
function Scroll({ walk, cols, rate = 1, children, ...props }: { walk: Walk; cols: number; rate?: number; children?: QiNode } & GroupProps) {
  const layer = useRef<Group>(null!);
  useTick((t, still) => {
    layer.current.position.x = -Math.floor(cameraX(footAt(walk, t, still).foot, cols) / rate);
  });
  return <group ref={layer} {...props}>{children}</group>;
}

/** 一朵云：两块色，每 144 毫秒往右挪一格，挪十二格回头 */
function Cloud({ i }: { i: number }) {
  const cloud = useRef<Group>(null!);
  useTick((t, still) => {
    const beat = still ? 0 : Math.floor(t * 1000 / 144);
    cloud.current.position.x = 11 + 48 * i + (beat + i * 5) % 12;
  });
  return (
    <group ref={cloud} position={[11 + 48 * i, 12 + i % 3 * 8, 0.5]}>
      <Flat at={[0, 0]} size={[16, 2]} role="mid" />
      <Flat at={[5, -2]} size={[8, 2]} role="mid" />
    </group>
  );
}

/** 小车：三张姿势各画一遍，迈步时轮着亮；还没动过时头顶悬一个朝下的箭头 */
function Cart({ atlas, walk }: { atlas: HTMLCanvasElement; walk: Walk }) {
  const cart = useRef<Group>(null!), cels = useRef<Group>(null!);
  const { facing, event } = walk.state;
  useTick((t, still) => {
    const { foot, moving, ms } = footAt(walk, t, still);
    const pose = moving ? (ms < STEP_MS / 2 ? 1 : 2) : 0;
    cart.current.position.x = foot;
    for (const [i, cel] of cels.current.children.entries()) cel.visible = i === pose;
  });
  return (
    <group ref={cart} position-z={4}>
      <group ref={cels}>
        {POSES.map((id) => (
          <Pixels key={id} box={[-8, FLOOR - CEL, CEL, CEL]} deps={[facing]} draw={(g) => {
            box(g, -6, FLOOR - 1, 12, 1, 'ink');
            glyph(g, atlas, id, 0, FLOOR - CEL, 'on-accent', facing < 0);
            box(g, 3 * facing, FLOOR - 8, 2, 2, 'ink');
          }} />
        ))}
      </group>
      {event === 'ready' && (
        <Pixels z={0.1} box={[-3, FLOOR - 22, 6, 4]} draw={(g) => {
          box(g, -3, FLOOR - 22, 6, 2, 'on-accent');
          box(g, -2, FLOOR - 20, 4, 1, 'on-accent');
          box(g, -1, FLOOR - 19, 2, 1, 'on-accent');
        }} />
      )}
    </group>
  );
}

/** 整个画面是一块看不见的可点区域：点在小径上，小车就往那儿走 */
function Path({ walk, cols, onHead }: { walk: Walk; cols: number; onHead: (point: Pixel) => void }) {
  const [over, hover] = useHover();
  useCursor(over && !walk.state.won);
  const now = useNow(), still = useStill();
  const head = (e: PointerEvent3D) => {
    if (!e.uv) return;
    const camera = cameraX(footAt(walk, now(), still).foot, cols);
    onHead({ x: Math.floor(e.uv.x * cols) + camera, y: Math.floor(e.uv.y * HEIGHT) });
  };
  return (
    <mesh position={[cols / 2, HEIGHT / 2, 8]} onClick={head} {...hover}>
      <planeGeometry args={[cols, HEIGHT]} /><meshBasicMaterial visible={false} />
    </mesh>
  );
}

/** 三个按钮排在画面右下角的地面上；画面小到地面放不下时宁可伸出下沿，也不压住轨道 */
function Pad({ cols, px, onPress }: { cols: number; px: number; onPress: (action: Action) => void }) {
  const low = Math.max(HEIGHT - 34 / px, FLOOR + 6 + 26 / px); // 按钮的大小不跟画面缩放，位置要按 px 折回来
  return (
    <>
      <Target name="向左走" text={false} position={[cols - 150 / px, low, 0]} onPress={() => onPress('left')} />
      <Target name="采摘" position={[cols - 92 / px, low, 0]} onPress={() => onPress('pick')} />
      <Target name="向右走" text={false} position={[cols - 34 / px, low, 0]} onPress={() => onPress('right')} />
    </>
  );
}

// ---------- 场景 ----------

function Scene() {
  const atlas = useAtlas();
  const { cols, px, position, scale } = useRaster();
  const { walk, press, head } = useDrive();
  const { state } = walk;
  return (
    <Stage sky={P.night}>
      <group position={position} scale={scale}>
        <Flat at={[0, 0]} size={[cols, HEIGHT]} role="sky" />
        <Scroll walk={walk} cols={cols} rate={3} position-z={1}>
          <Pixels box={[0, 13, 224, 59]} draw={far} />
          {Array.from({ length: 5 }, (_, i) => <Cloud key={i} i={i} />)}
        </Scroll>
        <Scroll walk={walk} cols={cols} position-z={2}>
          <Pixels box={[0, 42, COLUMNS * TILE, 54]} draw={rail} />
          <Gate atlas={atlas} open={held(state, 0)} bumped={state.event === 'blocked'} />
          {CROPS.map((tile, i) => (
            <Crop key={tile} atlas={atlas} tile={tile} picked={held(state, i)}
              fresh={state.object === tile && (state.event === 'gate-open' || state.event === 'picked')} />
          ))}
          <Relay atlas={atlas} state={state} />
          <Cart atlas={atlas} walk={walk} />
        </Scroll>
        {/* 小径比画面宽，滚出去的部分用两块边框色盖住 */}
        <Flat at={[-300, 0, 9]} size={[300, HEIGHT]} role="night" />
        <Flat at={[cols, 0, 9]} size={[300, HEIGHT]} role="night" />
        <Path walk={walk} cols={cols} onHead={head} />
        {!state.won && <Pad cols={cols} px={px} onPress={press} />}
      </group>
    </Stage>
  );
}

export default {
  id: 'chunky-8bit',
  name: '粗粒 8-bit 像素',
  kind: '2D',
  about: '十色画出暮色果园。沿轨道采下两颗灯果，第一颗会抬起挡路的闸门。',
  title: '灯果小径',
  hint: '采两颗灯果。点小径，或用 ← → 和空格。',
  win: '灯台亮了！',
  goal: 3,
  counter: (count) => `${Math.min(count, 2)} / 2`,
  tokens: {
    style: 'chunky-8bit',
    palette: P,
    type: { weight: 400, serif: false },
    radii: [0, 0],
    border: 2,
    shadow: '3px 3px 0 #182626',
  },
  css: `
#room { background: var(--ga-night); }
#stage canvas { image-rendering: pixelated; }
#identity h1 { color: var(--ga-surface); font-size: 32px; line-height: 1; letter-spacing: 0; }
#score { padding: 4px 8px; font-family: var(--mono); font-size: 18px; }
#tools { min-height: 44px; }
#tools p { max-width: none; padding: 4px 8px; font-size: 18px; line-height: 1.3; }
#room:has(#result:not([hidden])) #hint { visibility: hidden; }
#result {
  inset: auto auto calc(clamp(10px, 2.8cqw, 30px) + 4px) 4%; translate: none; max-width: 92%;
  padding: 4px 8px; text-align: start; font-size: 18px; line-height: 1.3;
}
#result:not([hidden]) { animation: none; }
#restart { padding: 4px 8px; font-size: 18px; line-height: 1; }
.ga-button:active { transform: none; }
.target {
  width: auto; min-width: 44px; height: 44px; padding: 4px 8px; background: var(--ga-surface);
  border: var(--ga-border) solid var(--ga-ink); box-shadow: var(--ga-shadow); font-size: 18px; line-height: 1;
}
.target:hover { color: var(--ga-on-accent); background: var(--ga-accent); }
.target:focus-visible, #restart:focus-visible { outline-color: var(--ga-surface); }
.target[aria-label="向左走"]::before { content: "←"; }
.target[aria-label="向右走"]::before { content: "→"; }
.target span, .target:hover span, .target:focus-visible span {
  position: static; padding: 0; border: 0; background: none; color: inherit; font-size: inherit; line-height: inherit;
}
.target, #restart { transition: background-color 112ms steps(4, end); }
@container (max-width: 620px) { #identity h1 { font-size: 24px; } }
@media (prefers-reduced-motion: reduce) { .target, #restart { transition: none; } }
`,
  Scene,
} satisfies Pack;
