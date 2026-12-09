// 纸模的台子：一张纸、机位、光、印好的地面。别的纸模组件（卡片、折页、镜头）都放在 <PaperStage> 里面。
// 机位、布光、地面印刷的做法和数值来自 papercraft 技能 v0.7.0 的台架（作者 xikhar，MIT），这里拆成了组件。
import * as THREE from 'three';
import { Fragment, h } from '../element.ts';
import type { RootState } from '../elements.ts';
import { createContext, useContext, useEffect, useMemo, useRef } from '../hooks.ts';
import { useFrame, useThree } from '../three-hooks.ts';
import type { QiNode } from '../types.ts';
import { Camera } from '../kit/stage.ts';
import { PAPER_LIGHT, PaperMaterial, paperTextures } from './material.ts';
import { rgba, rng, shade, tileNoise } from './print.ts';
import type { Pt } from './print.ts';
import { PaperSound, hashSeed } from './sound.ts';

type Vec3 = [number, number, number];

/** 台子备给里面用的东西 */
export interface Paper {
  stock: string; ground: string; heroHeight: number; printScale: number;
  /** 画面形状：相对 16:9 的宽、高，侧向留了多少，放大了多少 */
  frame: { wide: number; tall: number; lat: number; mag: number };
  /** 镜头看着的点 */
  target: THREE.Vector3;
  seed(): number;
  flap(object: THREE.Object3D, options?: { size?: number; up?: boolean; key?: unknown }): void;
  /** 纸纹；没有画布的环境里没有 */
  sheet?: HTMLCanvasElement; map?: THREE.Texture; normalMap?: THREE.Texture; unitsPerTile?: number;
  /** 台子自己用：出纸声的那一个，和这会儿是不是静音 */
  player: PaperSound; quiet: boolean;
}
const PaperContext = createContext<Paper | null>(null);
const rad = THREE.MathUtils.degToRad, clamp = THREE.MathUtils.clamp;

/** 台子备给里面用的东西：纸纹（sheet / map / normalMap）、印刷精度、主角身高、画面形状 frame、镜头看着的点 target、出纸声的 flap() */
export function usePaper(): Paper {
  const paper = useContext(PaperContext);
  if (!paper) throw new Error('qi3d/paper: 纸模的组件要放在 <PaperStage> 里面');
  return paper;
}

/**
 * 台子。备一张纸，铺底色，把渲染器的影子切到纸模用的那一种，管纸声。
 *   <PaperStage stock="#f2eee4" ground="#dcdad5">
 *     <PaperCamera … /> <PaperLights … /> <Lens … /> <Ground … /> …卡片和折页…
 *   </PaperStage>
 * stock：纸色（冷的世界用冷一点的白，不然印出来的白会发黄）。ground：纸面的底色，也是画面的底色。
 * heroHeight：这个世界里"一个人"多高，风和飘的东西按它定大小。printScale：印刷精细几倍（4K 出图给 2）。
 */
export function PaperStage({ stock = '#f6efe2', ground = '#d8cfb8', heroHeight = 3.6, printScale = 1, sound = true, children }: {
  /** 纸色 */
  stock?: string;
  /** 纸面的底色，也是画面的底色 */
  ground?: string;
  /** 这个世界里"一个人"多高 */
  heroHeight?: number;
  /** 印刷精细几倍（4K 出图给 2） */
  printScale?: number;
  /** 翻折出不出纸声 */
  sound?: boolean;
  children?: QiNode;
}) {
  const state = useThree();
  const { gl, scene } = state;

  const paper = useMemo((): Paper => {
    const canPrint = typeof document !== 'undefined'; // 没有画布的环境（测试）里不印，卡片用素色
    const player = new PaperSound(), at = new THREE.Vector3();
    let seeds = 0;
    return {
      ...(canPrint ? paperTextures({ color: stock, seed: 4, unitsPerTile: 5, fibres: 1.5, mottle: 0.08, normalStrength: 3, anisotropy: gl?.capabilities?.getMaxAnisotropy?.() ?? 1 }) : {}),
      stock, ground, heroHeight, printScale, player,
      quiet: false,
      frame: { wide: 1, tall: 1, lat: 1, mag: 1 },
      target: new THREE.Vector3(),
      /** 每张卡一个不重样的号：纸纹的偏移、纸色的深浅都从它来 */
      seed: () => ++seeds,
      /** 一张纸翻起或合上的那一声，摆在它在画面里的位置上。key 相同的几张（一件东西的几个面）只出一声 */
      flap(object, { size = 0.4, up = true, key = null } = {}) {
        if (this.quiet) return;
        object.getWorldPosition(at);
        const distance = Math.hypot(at.x - this.target.x, at.z - this.target.z) * 0.45;
        at.project(state.camera);
        player.flap({ size, up, key, pan: clamp(at.x, -1, 1), distance, seed: hashSeed('hinge', key, up ? 1 : 0) });
      },
    };
  }, [gl, stock, ground, heroHeight, printScale]);
  paper.quiet = !sound;

  useEffect(() => () => { paper.map?.dispose(); paper.normalMap?.dispose(); }, [paper]);

  // 浏览器要等用户动过手才让出声
  useEffect(() => {
    if (!sound || typeof window === 'undefined') return;
    const unlock = () => paper.player.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [paper, sound]);

  useEffect(() => {
    if (!gl?.shadowMap) return;
    const before = [gl.shadowMap.enabled, gl.shadowMap.type] as const;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.BasicShadowMap; // 纸材质自己做软影，它要读没过滤过的深度
    return () => { [gl.shadowMap.enabled, gl.shadowMap.type] = before; };
  }, [gl]);

  useEffect(() => {
    const before = scene.background;
    scene.background = new THREE.Color(ground);
    return () => { scene.background = before; };
  }, [scene, ground]);

  return h(PaperContext.Provider, { value: paper }, children);
}

const WIDE = 16 / 9;

/**
 * 画面形状对镜头的影响。构图按 16:9 定，别的形状保住短边：横的窄画面是裁掉两边，竖的是把镜头立起来再凑近一点。
 * 返回 fovY，以及相对 16:9 画面的宽 wide、高 tall，侧向还留多少 lat，放大了多少 mag。
 */
export function lensFor(fov: number, aspect: number, closer = 1.33) {
  const z = aspect < 1 ? Math.min(1 / aspect, Math.max(1, closer) ** (Math.log(1 / aspect) / Math.log(WIDE))) : 1;
  const ty0 = Math.tan(rad(fov / 2)), ty = aspect >= 1 ? ty0 : ty0 / aspect / z, wide = ty * aspect / (ty0 * WIDE);
  return { fovY: THREE.MathUtils.radToDeg(2 * Math.atan(ty)), wide, tall: ty / ty0, lat: Math.min(1, aspect / WIDE) * Math.min(1, wide), mag: z };
}

/**
 * 机位：长焦，从上往下看进纸模里。yaw / pitch 是角度，dist 是离 target 多远。
 *   <PaperCamera pitch={47} dist={66} target={[0, 1.5, -0.5]} drag />
 * subject：窄画面裁掉两边时要保住的那个点 [x, z]，镜头会朝它偏。
 * fit：画面比 16:9 窄的时候不裁两边、改成把镜头拉远，直到还看得见 16:9 画面的这么多（1 = 一点不丢）；不给就是裁。
 * drag：按住拖可以稍微转着看（左右各 12°，俯角 40°–55°：纸只铺到镜头看得见的地方，再低远处的边就露出来了）。
 * drift：镜头极轻的一点漂（手持的感觉），不要就给 false。
 * shortcut: 竖画面只是把镜头立起来，没有把主体往上提（原台架有），要认真做竖屏时再补。
 */
export function PaperCamera({ yaw = 0, pitch = 47, dist = 66, fov = 26, target = [2, 1.5, -6], subject = null, fit = 0, drag = false, drift = true, near = 5, far = 600 }: {
  yaw?: number; pitch?: number; dist?: number; fov?: number; target?: Vec3;
  /** 窄画面裁掉两边时要保住的点 [x, z] */
  subject?: [x: number, z: number] | null;
  /** 画面比 16:9 窄时改成拉远镜头，直到还看得见 16:9 画面的这么多 */
  fit?: number;
  drag?: boolean; drift?: boolean; near?: number; far?: number;
}) {
  const paper = usePaper();
  const state = useThree(), { canvas } = state;
  const cam = useRef<THREE.PerspectiveCamera>(null!);
  const m = useMemo(() => ({ yaw: 0, pitch, toYaw: 0, toPitch: pitch, dragged: false, aspect: 0, pull: 1, at: new THREE.Vector3() }), []);

  function place(state: RootState, dt: number): void {
    const c = cam.current, aspect = state.size.width / state.size.height;
    if (aspect !== m.aspect) { // 画面形状变了：换焦距，重新定看哪
      const L = lensFor(fov, aspect);
      Object.assign(paper.frame, L);
      c.fov = L.fovY;
      c.updateProjectionMatrix();
      m.aspect = aspect;
      m.pull = fit ? Math.max(1, fit / L.wide) : 1;
      const y = rad(yaw), rx = Math.cos(y), rz = -Math.sin(y);
      const k = subject ? ((subject[0] - target[0]) * rx + (subject[1] - target[2]) * rz) * (1 - L.lat) : 0;
      m.at.set(target[0] + rx * k, target[1], target[2] + rz * k);
      paper.target.copy(m.at);
    }
    const ease = 1 - Math.exp(-dt * 6), t = drift ? state.clock.elapsedTime : 0;
    m.yaw += (m.toYaw - m.yaw) * ease;
    m.pitch += (m.toPitch - m.pitch) * ease;
    const a = rad(yaw + m.yaw + Math.sin(t * 0.21) * (drift ? 0.5 : 0)), b = rad(m.pitch + Math.sin(t * 0.17) * (drift ? 0.3 : 0)), d = dist * m.pull;
    c.position.set(m.at.x + Math.sin(a) * Math.cos(b) * d, m.at.y + Math.sin(b) * d, m.at.z + Math.cos(a) * Math.cos(b) * d);
    c.lookAt(m.at);
    c.updateMatrixWorld();
  }

  // 属性变了重新摆一次；出场时也摆好，别的组件在第一帧之前就能问到机位
  useEffect(() => {
    m.aspect = 0;
    m.toPitch = pitch;
    if (!m.dragged) m.pitch = pitch;
    place(state, 0);
  }, [yaw, pitch, dist, fov, String(target), String(subject), fit]);
  useFrame(place);

  useEffect(() => {
    if (!drag || !canvas) return;
    let held = false;
    const down = () => { held = true; };
    const up = () => { held = false; };
    const move = (e: PointerEvent) => {
      if (!held) return;
      m.dragged = true;
      m.toYaw = clamp(m.toYaw - e.movementX * 0.15, -12, 12);
      m.toPitch = clamp(m.toPitch + e.movementY * 0.12, 40, 55);
    };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag, canvas]);

  return h(Camera, { ref: cam, fov, near, far });
}

/**
 * 纸模的光：一盏从侧上方来的主光（带影子），一盏正面的补光，一层天光。
 *   <PaperLights color="#fff0d8" fill="#e2e4de" sky="#f3f1e8" leak="#8f6a52" />
 * direction / fillDirection：从场景指向灯的方向。主光偏离镜头轴线 45°–65°、仰角 45° 上下，影子才落在镜头看得见的一侧。
 * leak：影子里透出来的颜色，这个世界的影子色，不能是灰或黑。wrap：明暗交界有多软。
 * target / extent：影子盖住的那块地的中心和半边长。softness：影子离开纸面每远一个单位，边缘虚开多少。
 */
export function PaperLights({
  color = '#ffdcb2', intensity = 3.0, direction = [-0.8, 0.95, 0.55],
  fill = '#f2dcc2', fillIntensity = 0.8, fillDirection = [0.45, 0.5, 1.0],
  sky = '#fff0da', bounce = '#b39a78', skyIntensity = 0.42,
  leak = '#a0602c', wrap = 0.3,
  target = [-1, 0, -12], extent = 50, distance = 100, mapSize = 4096, softness = 0.26, maxPenumbra = 1.4,
}: {
  color?: THREE.ColorRepresentation; intensity?: number; direction?: Vec3;
  fill?: THREE.ColorRepresentation; fillIntensity?: number; fillDirection?: Vec3;
  sky?: THREE.ColorRepresentation; bounce?: THREE.ColorRepresentation; skyIntensity?: number;
  /** 影子里透出来的颜色 */
  leak?: THREE.ColorRepresentation;
  wrap?: number;
  target?: Vec3; extent?: number; distance?: number; mapSize?: number; softness?: number; maxPenumbra?: number;
}) {
  const key = useRef<THREE.DirectionalLight>(null!), fillLight = useRef<THREE.DirectionalLight>(null!);
  const from = (dir: Vec3) => new THREE.Vector3(...dir).normalize().multiplyScalar(distance).add(new THREE.Vector3(...target)).toArray();

  useEffect(() => {
    for (const light of [key.current, fillLight.current]) { // 灯看向的点不在场景树里，得自己更新它的矩阵
      light.target.position.fromArray(target);
      light.target.updateMatrixWorld();
    }
    key.current.shadow.camera.updateProjectionMatrix();
  }, [String(target), extent, distance]);

  useEffect(() => {
    const width = 2 * extent, range = distance * 1.2;
    PAPER_LIGHT.pcss.value.set(maxPenumbra / width, (range * softness) / width, 0.02 / width, 0.3 / range);
    PAPER_LIGHT.leak.value.set(leak);
    PAPER_LIGHT.wrap.value = wrap;
    return () => PAPER_LIGHT.pcss.value.set(0, 0, 0, 0);
  }, [extent, distance, softness, maxPenumbra, leak, wrap]);

  return h(Fragment, null,
    h('directionalLight', {
      ref: key, color, intensity, position: from(direction), castShadow: true,
      'shadow-mapSize': [mapSize, mapSize], 'shadow-bias': -0.0004, 'shadow-normalBias': 0.02,
      'shadow-camera-left': -extent, 'shadow-camera-right': extent, 'shadow-camera-top': extent, 'shadow-camera-bottom': -extent,
      'shadow-camera-near': distance * 0.4, 'shadow-camera-far': distance * 1.6,
    }),
    h('directionalLight', { ref: fillLight, color: fill, intensity: fillIntensity, position: from(fillDirection) }),
    h('hemisphereLight', { color: sky, groundColor: bounce, intensity: skyIntensity }));
}

/** 印地面时给 draw 用的工具。坐标都是世界里的 x、z，X() / Z() 把它们换成画布上的像素 */
/** 印地面时给 draw 的工具。坐标是世界里的 x、z，X() / Z() 换成画布像素 */
export interface GroundTools {
  g: CanvasRenderingContext2D; W: number; H: number; ppu: number;
  X(x: number): number; Z(z: number): number; rnd(): number;
  washes(colors: string[], options?: { scales?: [count: number, r0: number, r1: number, alpha: number][] }): void;
  torn(outline: Pt[], fill: string, fringe?: string): void;
  bandOf(points: Pt[], half: number | ((t: number) => number)): Pt[];
  line(points: Pt[], width: number, color: string): void;
  drifts(draw: (px: number, py: number) => void, options?: { n?: number; inside?: number; outside?: number; threshold?: number }): void;
}
function groundTools(g: CanvasRenderingContext2D, { x0, z0 }: { x0: number; z0: number }, W: number, H: number, ppu: number, rnd: () => number): GroundTools {
  const X = (x: number) => (x - x0) * ppu, Z = (z: number) => (z - z0) * ppu;
  const trace = (pts: Pt[]) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); };
  return {
    g, W, H, ppu, X, Z, rnd,
    /** 三种大小的水彩渍，边缘留一圈深色的水线 */
    washes(colors, { scales = [[60, 180, 460, 0.3], [200, 50, 150, 0.2], [700, 10, 34, 0.12]] } = {}) {
      for (const [n, r0, r1, a] of scales) for (let i = 0; i < n; i++) {
        const x = rnd() * W, y = rnd() * H, r = r0 + rnd() * (r1 - r0), col = colors[Math.floor(rnd() * colors.length)];
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, rgba(col, a * 0.6)); gr.addColorStop(0.78, rgba(col, a)); gr.addColorStop(0.9, rgba(shade(col, -0.15), a * 1.2)); gr.addColorStop(1, rgba(col, 0));
        g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
    },
    /** 一块撕出来的纸：边是毛的，带一圈发白的纤维，不是喷枪喷出来的色带 */
    torn(pts, fill, fringe = 'rgba(255,248,230,0.7)') {
      const out: Pt[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 0.18));
        for (let k = 0; k < n; k++) { const t = k / n, j = (rnd() - 0.5) * 0.12 + Math.sin((ax + az + t * L) * 1.7) * 0.05; out.push([ax + (bx - ax) * t + j, az + (bz - az) * t + j]); }
      }
      trace(out); g.closePath();
      g.fillStyle = fill; g.fill(); g.strokeStyle = fringe; g.lineWidth = 0.15 * ppu; g.stroke();
    },
    /** 沿一条折线 [[x, z], …] 两边各宽 half 的带子（half 可以是 (0..1) => 宽），拿去给 torn 印路、印河 */
    bandOf(pts, half) {
      const left: Pt[] = [], right: Pt[] = [];
      pts.forEach(([x, z], i) => {
        const [ax, az] = pts[Math.max(0, i - 1)], [bx, bz] = pts[Math.min(pts.length - 1, i + 1)], tx = bx - ax, tz = bz - az, n = Math.hypot(tx, tz) || 1;
        const w = typeof half === 'function' ? half(i / Math.max(1, pts.length - 1)) : half;
        left.push([x - tz / n * w, z + tx / n * w]); right.push([x + tz / n * w, z - tx / n * w]);
      });
      return [...left, ...right.reverse()];
    },
    /** 沿折线画一笔 */
    line(pts, width, color) { g.strokeStyle = color; g.lineWidth = width * ppu; g.lineCap = 'round'; g.lineJoin = 'round'; trace(pts); g.stroke(); },
    /** 成片聚着的小记号（砂砾、草、落叶）：fn(px, py) 在聚起来的位置上被叫到。均匀地撒会像盖章 */
    drifts(fn, { n = 9000, inside = 0.5, outside = 0.005, threshold = 0.68 } = {}) {
      const mask = tileNoise(256, 9, rnd), at = (x: number, y: number) => mask[(Math.floor(y / H * 256) & 255) * 256 + (Math.floor(x / W * 256) & 255)];
      for (let k = 0; k < n; k++) { const x = rnd() * W, y = rnd() * H; if (rnd() > (at(x, y) > threshold ? inside : outside)) continue; fn(x, y); }
    },
  };
}

/**
 * 印好的地面：一整张纸，比画面大得多。draw(tools) 往上印，tools 见 groundTools；印完会把纸纹叠上去。
 *   <Ground bounds={{ x0: -58, x1: 58, z0: -52, z1: 34 }} draw={printYard} />
 * draw 要是稳定的引用（模块里的函数，或者 useCallback），换一个就重印一遍。bounds 之外是不印东西的素纸。
 */
export function Ground({ draw, bounds = { x0: -40, x1: 40, z0: -40, z1: 30 }, ppu = 22, seed = 20, beyond = 800 }: {
  /** 要是稳定的引用，换一个就重印 */
  draw?: (tools: GroundTools) => void;
  bounds?: { x0: number; x1: number; z0: number; z1: number };
  ppu?: number; seed?: number; beyond?: number;
}) {
  const paper = usePaper();
  const { x0, x1, z0, z1 } = bounds, w = x1 - x0, d = z1 - z0;

  const sheet = useMemo(() => {
    if (!paper.sheet) return null;
    const W = Math.round(w * ppu), H = Math.round(d * ppu);
    // 画布有大小上限；draw 里一律按 ppu 像素算，这里再整体缩放
    const k = Math.min(paper.printScale, 16000 / Math.max(W, H), Math.sqrt(1.2e8 / (W * H)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(W * k); canvas.height = Math.round(H * k);
    const g = canvas.getContext('2d')!;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.fillStyle = paper.ground; g.fillRect(0, 0, W, H);
    draw?.(groundTools(g, bounds, W, H, ppu, rng(seed)));
    g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(paper.sheet, 'repeat')!; g.fillRect(0, 0, W, H); // 纸从印刷底下透出来
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = paper.map!.anisotropy;
    const normalMap = paper.normalMap!.clone();
    normalMap.repeat.set(w / paper.unitsPerTile!, d / paper.unitsPerTile!);
    const page = new PaperMaterial({ map, normalMap });
    page.normalScale.set(0.9, 0.9);
    const farMap = paper.map!.clone();
    farMap.repeat.set(beyond / paper.unitsPerTile!, beyond / paper.unitsPerTile!);
    const plain = new PaperMaterial({ color: paper.ground, map: farMap });
    return { page, plain, dispose() { map.dispose(); normalMap.dispose(); farMap.dispose(); page.dispose(); plain.dispose(); } };
  }, [paper, draw, x0, x1, z0, z1, ppu, seed, beyond]);
  useEffect(() => () => sheet?.dispose(), [sheet]);

  const flat = { 'rotation-x': -Math.PI / 2, receiveShadow: true };
  return h(Fragment, null,
    h('mesh', { ...flat, position: [(x0 + x1) / 2, 0, (z0 + z1) / 2], ...(sheet && { material: sheet.page }) }, h('planeGeometry', { args: [w, d] })),
    h('mesh', { ...flat, 'position-y': -0.02, ...(sheet && { material: sheet.plain }) }, h('planeGeometry', { args: [beyond, beyond] })));
}
