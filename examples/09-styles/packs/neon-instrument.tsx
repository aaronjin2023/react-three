// 霓虹矢量仪表 ·「夜间中继」：哑光仪表板上三个端子，先接入、蓄满两格、再泄放，把右下的信标点亮。
// 复刻自 Game-Anything 风格包 neon-instrument 的示例场景（MIT）；信标里的塔是 Kenney 的 CC0 素材。
import type { BufferGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { useMemo, useRef, useState } from 'qi3d';
import { Paint, Stage, Target, clamp, easeOut, lerp, useImage, useNow, useRound, useTick } from '../host/index.ts';
import { line, oval, rect, shape } from '../host/draw.ts';
import type { Box, G, Pack, PaintProps, Point } from '../host/index.ts';

const A = './assets/neon-instrument/';
const P = { sky: '#090f16', surface: '#172431', ink: '#eef6ee', accent: '#82e0d7', 'on-accent': '#0c2225', danger: '#ffc58a', success: '#b3e8a6', mid: '#748c9f', night: '#0b141d', ground: '#2d4352' };
const CAPACITY = 2, GOAL = 2 + CAPACITY;
const FAST = 0.12, ACTION = 0.46, IDLE = 3.2; // 这套画风的三档节奏（秒）
const CX = 480, CY = 254;
type PortId = 'intake' | 'store' | 'vent';
/** 一个端子：叫什么、在哪、信号从它沿哪条线走 */
type Terminal = { id: PortId; name: string; x: number; y: number; trace: Point[] };
/** 中继的状态：接入了没有、蓄了几格、发出去了没有 */
type Relay = { connected: boolean; stored: number; sent: boolean };

const PORTS: Terminal[] = [
  { id: 'intake', name: '接入', x: 222, y: 174, trace: [[222, 174], [320, 174], [371, 225]] },
  { id: 'store', name: '蓄能', x: 480, y: 438, trace: [[480, 438], [480, 370]] },
  { id: 'vent', name: '泄放', x: 738, y: 174, trace: [[589, 225], [640, 174], [738, 174]] },
];
const BEACON: Point = [738, 338];
const OUTPUT: Point[] = [[738, 174], [792, 228], [792, 284], BEACON];
const CUES: Record<PortId, string> = { intake: '点亮信标。先打开接入端。', store: '向仪表蓄能，填满两格。', vent: '两格已满，泄放并点亮信标。' };

const OFF: Relay = { connected: false, stored: 0, sent: false }; // 中继一开始的样子

const signal = (id: PortId) => (id === 'vent' ? P.danger : P.accent);
/** 表盘上 0 到 1 对应的角度：从 200° 起扫过 140° */
const sweep = (f: number) => (200 + 140 * f) * Math.PI / 180;
const polar = (radius: number, angle: number): Point => [CX + radius * Math.cos(angle), CY + radius * Math.sin(angle)];

// ---------- 规则 ----------

/** 轮到哪个端子：先接入，再蓄满两格，最后泄放 */
function nextPort(relay: Relay): PortId | null {
  if (relay.sent) return null;
  if (!relay.connected) return 'intake';
  return relay.stored < CAPACITY ? 'store' : 'vent';
}

/** 点一个端子：新的状态、有没有信号沿线路走（signal）、点错了的那句话（warning） */
function operate(relay: Relay, id: PortId): { state: Relay; signal?: boolean; warning?: string } {
  if (id === nextPort(relay)) {
    if (id === 'intake') return { state: { ...relay, connected: true }, signal: true };
    if (id === 'store') return { state: { ...relay, stored: relay.stored + 1 }, signal: true };
    return { state: { ...relay, stored: 0, sent: true }, signal: true };
  }
  if (!relay.connected) return { state: relay, warning: '先打开接入端。' };
  if (id === 'intake') return { state: relay, warning: '已经接入。' };
  if (id === 'store') return { state: relay, warning: '两格已经蓄满。' };
  if (relay.stored > 0) return { state: { ...relay, stored: 0 }, signal: true, warning: '泄放过早。重新蓄满两格。' };
  return { state: relay, warning: '储能格是空的。' };
}

/** 这一局数到几：接入算一步，每蓄一格一步，发出去就到头 */
const tally = (relay: Relay) => (relay.sent ? GOAL : Number(relay.connected) + relay.stored);

// ---------- 画法 ----------

/** 切掉四个角的矩形 */
function chamfer(x: number, y: number, w: number, h: number, corner: number): Point[] {
  return [
    [x + corner, y], [x + w - corner, y], [x + w, y + corner], [x + w, y + h - corner],
    [x + w - corner, y + h], [x + corner, y + h], [x, y + h - corner], [x, y + corner],
  ];
}

/** 一串点四周各留出 pad 的外框，给 Paint 的 box 用 */
function around(points: readonly Point[], pad: number): Box {
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const x = Math.min(...xs) - pad, y = Math.min(...ys) - pad;
  return [x, y, Math.max(...xs) + pad - x, Math.max(...ys) + pad - y];
}

/** 折线上按长度走到 f（0 到 1）处的那个点 */
function along(points: readonly Point[], f: number): Point {
  const lengths = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1]));
  let left = f * lengths.reduce((sum, length) => sum + length, 0);
  for (const [i, length] of lengths.entries()) {
    if (left <= length) return [lerp(points[i][0], points[i + 1][0], left / length), lerp(points[i][1], points[i + 1][1], left / length)];
    left -= length;
  }
  return points[points.length - 1];
}

/** 不动的底板：机壳、面板和上面的细横纹、两侧的刻度尺和螺丝、上下四段折线 */
function panel(g: G) {
  shape(g, chamfer(30, 24, 900, 512, 38), P.night, P.ground, 2);
  shape(g, chamfer(48, 42, 864, 476, 28), P.surface, P.ground, 2);
  g.save();
  g.clip(); // 横纹只落在面板里
  g.globalAlpha = 0.18;
  for (let y = 66; y < 510; y += 16) line(g, [[48, y], [912, y]], P.mid);
  g.restore();
  for (const x of [100, 860]) {
    line(g, [[x, 94], [x, 466]], P.ground, 2);
    for (let y = 110; y <= 450; y += 20) line(g, [[x - 5, y], [x + 5, y]], P.ground, 2);
    for (const y of [77, 483]) {
      oval(g, x, y, 7, 7, P.night, P.ground, 2);
      line(g, [[x - 3, y + 2], [x + 3, y - 2]], P.mid);
    }
  }
  for (const y of [77, 483]) {
    const bend = y + (y < CY ? 24 : -24);
    line(g, [[120, y], [334, y], [358, bend]], P.ground, 2);
    line(g, [[840, y], [626, y], [602, bend]], P.ground, 2);
  }
}

/** 表盘不动的部分：三圈表壳和十三道刻度 */
function dial(g: G) {
  oval(g, CX, CY, 119, 119, P.night, P.mid, 2);
  oval(g, CX, CY, 106, 106, P.surface, P.ground, 2);
  oval(g, CX, CY, 93, 93, P.night, P.ground, 2);
  for (let i = 0; i <= 12; i++) {
    const angle = sweep(i / 12), major = i % 3 === 0;
    line(g, [polar(90, angle), polar(major ? 73 : 82, angle)], major ? P.mid : P.ground, 2);
  }
}

// ---------- 玩法 ----------

/**
 * 操作中继：relay 是它现在的状态；pulse 是最近一粒沿线路走的信号 { path, at }；
 * rejected 是刚点错的端子和时刻 { port, at }，点对一下就清掉。
 */
type Board = { relay: Relay; pulse: { path: Point[]; at: number } | null; rejected: { port: Terminal; at: number } | null };

function useRelay() {
  const [board, setBoard] = useState<Board>({ relay: OFF, pulse: null, rejected: null });
  const { progress, miss, notice, hint } = useRound();
  const now = useNow();
  const press = (port: Terminal) => {
    const at = now();
    const { state: relay, signal: moved, warning } = operate(board.relay, port.id);
    setBoard({
      relay,
      // 泄放成功的那一粒接着走到信标；泄早了的只走到端子
      pulse: moved ? { path: relay.sent ? [...port.trace, ...OUTPUT.slice(1)] : port.trace, at } : board.pulse,
      rejected: warning ? { port, at } : null,
    });
    if (warning) miss(warning);
    else notice(); // 点对了，上一句提示马上收掉
    const next = nextPort(relay);
    hint(next ? CUES[next] : '');
    progress(tally(relay));
  };
  return { ...board, press };
}

// ---------- 部件 ----------

/** 面板两侧一上一下扫过的两道短线 */
function Scan() {
  const bars = useRef<Group>(null!);
  useTick((t, still) => { bars.current.position.y = still ? 284 : 100 + (t / IDLE % 1) * 360; });
  return (
    <group ref={bars} position={[0, 284, 1]}>
      {[113.5, 846.5].map((x) => (
        <mesh key={x} position={[x, 0, 0]}>
          <planeGeometry args={[79, 2]} />
          <meshBasicMaterial color={P.mid} transparent opacity={0.28} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

/** 一张纯色材质的平面：改它的透明度不用再判断材质是哪一种 */
type Dot = Mesh<BufferGeometry, MeshBasicMaterial>;

/** 一团往外淡掉的光。其余属性（opacity、z、ref）落在这层画上 */
function Glow({ at: [x, y], radius, color, ...props }: { at: Point; radius: number; color: string } & Omit<PaintProps, 'box' | 'draw' | 'deps'>) {
  return (
    <Paint box={[x - radius, y - radius, radius * 2, radius * 2]} deps={[color]} draw={(g) => {
      const fade = g.createRadialGradient(x, y, 5, x, y, radius);
      fade.addColorStop(0, color);
      fade.addColorStop(1, color + '00');
      rect(g, x - radius, y - radius, radius * 2, radius * 2, fade);
    }} {...props} />
  );
}

/** 轮到的那个端子底下的光晕，慢慢呼吸 */
function Halo({ port }: { port: Terminal }) {
  const halo = useRef<Dot>(null!);
  useTick((t, still) => { halo.current.material.opacity = still ? 0.1 : 0.1 + 0.02 * Math.sin(2 * Math.PI * t / IDLE); });
  return <Glow ref={halo} at={[port.x, port.y]} radius={76} color={signal(port.id)} z={2} />;
}

/** 一段线路：通着电的是亮色粗线，接通过的是细实线，还没轮到的是虚线 */
function Trace({ points, color, live, dashed, z }: { points: Point[]; color: string; live: boolean; dashed: boolean; z: number }) {
  return (
    <Paint box={around(points, 3)} z={z} deps={[color, live, dashed]} draw={(g) => {
      g.lineJoin = 'round';
      g.setLineDash(dashed ? [6, 8] : []);
      line(g, points, color, live ? 4 : 2.5);
    }} />
  );
}

/** 全部线路：三个端子各一段，加上泄放端到信标的那一段。next 是轮到的端子，complete 是各端子接通过没有 */
function Wiring({ next, complete, sent }: { next: PortId | null; complete: Record<PortId, boolean>; sent: boolean }) {
  return (
    <>
      {PORTS.map(({ id, trace }, i) => {
        const live = id === next || (id === 'vent' && sent);
        return <Trace key={id} points={trace} color={live ? signal(id) : P.mid} live={live} dashed={!live && !complete[id]} z={4 + i * 0.1} />;
      })}
      <Trace points={OUTPUT} color={sent ? P.success : P.ground} live={sent} dashed={!sent} z={4.3} />
    </>
  );
}

/** 表盘里的一格储能：蓄上了就填实，中间压一道深色短线 */
function Cell({ i, filled }: { i: number; filled: boolean }) {
  const x = 432 + i * 53;
  return (
    <Paint box={[x - 2, 284, 47, 29]} z={7} deps={[filled]} draw={(g) => {
      g.lineJoin = 'round';
      shape(g, chamfer(x, 286, 43, 25, 4), filled ? P.accent : P.night, filled ? P.ink : P.mid, 2);
      if (filled) line(g, [[x + 12, 299], [x + 31, 299]], P['on-accent'], 3);
    }} />
  );
}

/** 表盘：指针连着轴心绕表心转，指到蓄了几成；底下两格储能；发出去以后打一个勾 */
function Gauge({ relay }: { relay: Relay }) {
  const color = relay.connected ? P.ink : P.mid;
  return (
    <>
      <Paint box={[CX - 121, CY - 121, 242, 242]} z={5} draw={dial} />
      <group position={[CX, CY, 6]} rotation-z={sweep(relay.stored / CAPACITY)}>
        <Paint box={[-12, -12, 81, 24]} deps={[color]} draw={(g) => {
          line(g, [[0, 0], [67, 0]], color, 4);
          oval(g, 0, 0, 10, 10, P.night, color, 2);
        }} />
      </group>
      {Array.from({ length: CAPACITY }, (_, i) => <Cell key={i} i={i} filled={i < relay.stored} />)}
      {relay.sent && (
        <Paint box={[460, 322, 39, 27]} z={8} draw={(g) => {
          g.lineJoin = 'round';
          line(g, [[464, 334], [475, 345], [495, 326]], P.success, 4);
        }} />
      )}
    </>
  );
}

/** 端子：轮到它（active）时描白边、四角加白框，接通过的（complete）描亮色；里面的图形分别是插口、电量柱、放出去的箭头 */
function Port({ port, active, complete, disabled, onPress }: { port: Terminal; active: boolean; complete: boolean; disabled: boolean; onPress: () => void }) {
  const { id, name, x, y } = port;
  const outline = active ? P.ink : complete ? P.accent : P.mid;
  return (
    <>
      <group position={[x, y, 9]}>
        <Paint box={[-36, -32, 72, 64]} deps={[outline]} draw={(g) => {
          g.lineJoin = 'round';
          shape(g, chamfer(-34, -30, 68, 60, 10), P.night, outline, active ? 3 : 2);
          if (id === 'intake') {
            shape(g, [[-11, -9], [11, -9], [11, 9], [-11, 9]], null, outline, 3);
            line(g, [[-17, -5], [-11, -5]], outline, 3);
            line(g, [[-17, 5], [-11, 5]], outline, 3);
          } else if (id === 'store') {
            for (const height of [8, 17, 26]) rect(g, height - 22, 13 - height, 5, height, outline);
          } else {
            shape(g, [[-10, -13], [14, 0], [-10, 13]], null, outline, 3);
          }
        }} />
        {active && (
          <Paint box={[-46, -41, 92, 82]} z={0.5} draw={(g) => {
            g.lineJoin = 'round';
            for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
              line(g, [[dx * 43, dy * 26], [dx * 43, dy * 38], [dx * 31, dy * 38]], P.ink, 4);
            }
          }} />
        )}
      </group>
      <Target name={name} position={[x, y, 0]} width={78} height={72} next={active} disabled={disabled} onPress={onPress} />
    </>
  );
}

/** 一张图只留形状、换成一种颜色，画在 size 见方的小画布上 */
function useSilhouette(src: string, size: number, color: string) {
  const image = useImage(src);
  return useMemo(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0, size, size);
    g.globalCompositeOperation = 'source-in';
    rect(g, 0, 0, size, size, color);
    return canvas;
  }, [image, size, color]);
}

/** 信标：没点亮时塔是暗的、只有一道波纹；点亮后塔变亮，波纹三道，底下多一团光 */
function Beacon({ sent }: { sent: boolean }) {
  // 塔换成亮线的白，和底框画在同一张上：细线单独贴成一层透明图会发暗
  const tower = useSilhouette(A + 'tower.png', 80, P.ink);
  const tone = sent ? P.success : P.mid;
  return (
    <>
      {sent && <Glow at={BEACON} radius={82} color={P.success} opacity={0.13} z={3} />}
      <group position={[...BEACON, 10]}>
        <Paint box={[-39, -34, 78, 68]} deps={[sent]} draw={(g) => {
          g.lineJoin = 'round';
          shape(g, chamfer(-37, -32, 74, 64, 9), P.night, tone, 2);
          g.globalAlpha = sent ? 0.86 : 0.36;
          g.drawImage(tower, -20, -14, 40, 40);
          g.globalAlpha = 1;
          for (const radius of sent ? [13, 22, 31] : [13]) {
            g.beginPath();
            g.arc(0, 0, radius, Math.PI * 1.22, Math.PI * 1.78);
            g.strokeStyle = tone;
            g.lineWidth = 2.5;
            g.stroke();
          }
        }} />
      </group>
    </>
  );
}

/** 沿线路跑过去的一粒信号：先快后慢，后半程淡掉 */
function Pulse({ path, at }: { path: Point[]; at: number }) {
  const mark = useRef<Dot>(null!);
  useTick((t, still) => {
    const age = t - at, dot = mark.current;
    dot.visible = !still && age < ACTION;
    if (!dot.visible) return;
    const [x, y] = along(path, easeOut(age / ACTION));
    dot.position.set(x, y, 11);
    dot.material.opacity = 1 - clamp((age - FAST) / (ACTION - FAST));
  });
  return (
    <mesh ref={mark} visible={false} scale={[8, 6, 1]}>
      <circleGeometry args={[1, 4]} />
      <meshBasicMaterial color={P.ink} transparent depthWrite={false} />
    </mesh>
  );
}

/** 点错的端子右上角的小叉，过一秒自己收掉 */
function Reject({ port, at }: { port: Terminal; at: number }) {
  const mark = useRef<Group>(null!);
  useTick((t) => { mark.current.visible = t - at < 1.05; });
  return (
    <group ref={mark} position={[port.x + 31, port.y - 26, 12]}>
      <Paint box={[-13, -13, 26, 26]} draw={(g) => {
        oval(g, 0, 0, 11, 11, P.night, P.danger, 2);
        line(g, [[-4, -4], [4, 4]], P.danger, 2);
        line(g, [[-4, 4], [4, -4]], P.danger, 2);
      }} />
    </group>
  );
}

// ---------- 场景 ----------

function Scene() {
  const { relay, pulse, rejected, press } = useRelay();
  const next = nextPort(relay);
  const active = PORTS.find((port) => port.id === next);
  const complete = { intake: relay.connected, store: relay.stored === CAPACITY || relay.sent, vent: relay.sent };
  return (
    <Stage sky={P.sky}>
      <Paint draw={panel} />
      <Scan />
      {active && <Halo port={active} />}
      <Wiring next={next} complete={complete} sent={relay.sent} />
      <Gauge relay={relay} />
      <Beacon sent={relay.sent} />
      {pulse && <Pulse {...pulse} />}
      {rejected && <Reject {...rejected} />}
      {PORTS.map((port) => (
        <Port key={port.id} port={port} active={port === active} complete={complete[port.id]} disabled={relay.sent} onPress={() => press(port)} />
      ))}
    </Stage>
  );
}

export default {
  id: 'neon-instrument',
  name: '霓虹矢量仪表',
  kind: '2D',
  about: '哑光仪表底板与细窄线路，强光只落在正在工作的部件上。',
  title: '夜间中继',
  hint: CUES.intake,
  win: '信标已点亮',
  goal: GOAL,
  counter: (count, goal) => (count === goal ? '已发送' : `蓄能 ${Math.max(0, count - 1)} / ${CAPACITY}`),
  tokens: {
    style: 'neon-vector',
    palette: P,
    type: { weight: 600, serif: false, font: 'ui-monospace, "SF Mono", Menlo, Consolas, var(--sans)' },
    radii: [6, 4],
    border: 1,
    shadow: '0 2px 0 var(--ga-night)',
  },
  css: `
.ga-hud { border-color: var(--ga-mid); border-inline-start: 3px solid var(--ga-accent); }
.ga-button { border-color: var(--ga-mid); }
.ga-toast { border-color: var(--ga-mid); border-inline-start-width: 4px; }
#room { --stage-center: 49%; --stage-w: min(100cqw, 111cqh); background: var(--ga-sky); -webkit-font-smoothing: auto; }
#stage { top: var(--stage-center); }
#identity { inset: max(12px, 4cqh) 5% auto; align-items: end; }
#identity h1 { font-size: clamp(22px, 4cqw, 58px); line-height: 1; }
#score { font-size: 13px; padding: 4px 8px; }
#tools { inset: auto 5% max(8px, 4cqh); flex-wrap: wrap; }
#tools p { background: var(--ga-night); border-inline-start: 2px solid var(--ga-accent); font-size: 16px; line-height: 1.25; }
#tools p:empty { display: none; }
#tools button { font-size: 13px; }
#result { inset: calc(var(--stage-center) + var(--stage-h) * 0.48) auto auto 50%; padding: 4px 8px; font-size: 16px; line-height: 1.25; }
#result:not([hidden]) { animation-name: relay-result; }
@keyframes relay-result { from { opacity: 0.75; } to { opacity: 1; } }
.target { border-radius: var(--ga-radius-action); }
.target span { bottom: calc(-1.25em - 4px); border: 1px solid var(--ga-mid); border-radius: var(--ga-radius-edge); color: var(--ga-ink); background: var(--ga-night); font-size: 13px; padding: 4px 8px; }
.target[data-next] span { background: var(--ga-ink); border-color: var(--ga-ink); color: var(--ga-night); box-shadow: none; }
.target:disabled span { opacity: 1; }
.target:focus-visible { outline: 2px dashed var(--ga-ink); outline-offset: 2px; }
@media (max-aspect-ratio: 6/7) {
  #room { --stage-center: 47%; --stage-w: min(134cqw, 111cqh); }
  #identity { align-items: start; }
  #identity h1 { font-size: clamp(22px, 7cqw, 36px); }
  #tools p { flex: 1 0 100%; max-width: 100%; }
}
@media (max-height: 520px) {
  #room { --stage-center: 46%; --stage-w: min(100cqw, 102cqh); }
  #identity { inset-block-start: 8px; }
  #tools { inset-block-end: 8px; }
  #tools p, #result { font-size: 13px; }
}
@media (max-height: 300px) {
  #room { --stage-w: min(100cqw, 93cqh); }
  #result { inset-block-start: calc(var(--stage-center) + var(--stage-h) * 0.44); }
}
`,
  Scene,
} satisfies Pack;
