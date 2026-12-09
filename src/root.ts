// 渲染根：渲染器、默认相机、帧循环、尺寸、事件，全部收在一个 createRoot 里。
import * as THREE from 'three';
import { createEvents } from './events.ts';
import * as host from './host.ts';
import { createTree } from './reconciler.ts';
import type { Root, RootOptions, RootState } from './elements.ts';
import type { QiNode, Ref, RootLike } from './types.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

type FrameCallback = (state: RootState, delta: number) => void;
interface FrameSub { ref: Ref<FrameCallback>; priority: number; live: boolean }

/**
 * createRoot(target, options).render(<App />)
 * target：容器元素（自动建 canvas 并铺满）、canvas，或一个 three 对象（无渲染器模式：嵌进已有 three 应用，或在 Node 里测试）。
 * options：camera（属性对象或相机实例）、orthographic、shadows、dpr、frameloop（'always' | 'demand' | 'never'）、
 *          gl（WebGLRenderer 参数、渲染器实例，或 (canvas) => renderer）、flat（关掉色调映射）、scene、onCreated、onPointerMissed
 */
export function createRoot(target: HTMLElement | THREE.Object3D, options: RootOptions = {}): Root {
  const headless = !!(target as THREE.Object3D)?.isObject3D;
  let canvas: HTMLCanvasElement | null = null, measure: HTMLElement | null = null, ownCanvas = false, ownGl = false, gl: any = null;
  const scene = headless ? (target as THREE.Scene) : options.scene ?? new THREE.Scene();

  if (!headless) {
    if (target instanceof HTMLCanvasElement) {
      canvas = measure = target;
    } else {
      measure = target as HTMLElement;
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
      if (getComputedStyle(measure).position === 'static') measure.style.position = 'relative';
      measure.appendChild(canvas);
      ownCanvas = true;
    }
    const custom = options.gl as any;
    if (typeof custom === 'function') gl = custom(canvas);
    else if (custom?.render) gl = custom;
    else {
      gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, ...custom });
      ownGl = true;
      // Neutral 色调映射不改变中低亮度的颜色：写 '#8fc06a' 看到的就是 '#8fc06a'。老版本 three 没有它，退回 ACES
      if (!options.flat) gl.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
    }
    if (options.shadows && gl.shadowMap) gl.shadowMap.enabled = true;
  }

  let camera = options.camera as any;
  if (!camera?.isCamera) {
    camera = options.orthographic
      ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)
      : new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    camera.position.set(0, 0, 5);
    if (options.orthographic) camera.zoom = 100;
    const given = options.camera as Record<string, any> | undefined;
    for (const k in given) host.setProp(camera, k, given[k]);
    if (!given?.rotation && !given?.quaternion) camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  const listeners = new Set<() => void>();
  // 每帧回调放数组里，按 priority 由小到大。订阅只往后加、退订只打记号，都是 O(1)：
  // 一万个组件各用一次 useFrame 时，照"每次都拷一份再排序"的做法，光挂上去就要半秒
  let frameSubs: FrameSub[] = [];
  let unsorted = false, gone = 0;
  const frameloop = options.frameloop ?? 'always';
  let raf = 0, last = 0, disposed = false;

  const state = {
    gl, scene, camera, canvas,
    raycaster: new THREE.Raycaster(),
    pointer: new THREE.Vector2(),
    clock: { elapsedTime: 0, delta: 0 },
    size: { width: 1, height: 1 },
    get frameloop() { return frameloop; },
    invalidate,
    advance,
    /** 改根状态（常用：set({ camera })），会通知用了 useThree 的组件 */
    set(partial: Record<string, any>) {
      Object.assign(state, partial);
      if (partial.camera) fitCamera();
      notify();
      invalidate();
    },
  } as unknown as RootState;

  const root: RootLike = {
    state,
    host,
    interactive: new Set<THREE.Object3D>(),
    invalidate,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    subscribeFrame(ref: Ref<FrameCallback>, priority: number) {
      const sub: FrameSub = { ref, priority, live: true };
      if (frameSubs.length && frameSubs[frameSubs.length - 1].priority > priority) unsorted = true;
      frameSubs.push(sub);
      return () => {
        if (!sub.live) return;
        sub.live = false;
        // 没人推进帧（无渲染器、'never'）时也不能让退订的越积越多
        if (++gone > 32 && gone > frameSubs.length >> 1) tidyFrameSubs();
      };
    },
  };

  function tidyFrameSubs(): void {
    if (gone) frameSubs = frameSubs.filter((s) => s.live);
    if (unsorted) frameSubs.sort((a, b) => a.priority - b.priority); // 排序是稳定的：同一档里还是先订的先跑
    gone = 0;
    unsorted = false;
  }

  function notify(): void {
    for (const fn of [...listeners]) fn();
  }

  /** 推进一帧：跑 useFrame 回调并渲染。frameloop='never' 或无渲染器模式下由你来调 */
  function advance(delta = 0): void {
    state.clock.delta = delta;
    state.clock.elapsedTime += delta;
    if (gone || unsorted) tidyFrameSubs();
    let manual = false;
    const subs = frameSubs; // 这一帧里新订的下一帧才跑；这一帧里退订的（组件卸载了）不再跑
    for (let i = 0, n = subs.length; i < n; i++) {
      const s = subs[i];
      if (!s.live) continue;
      s.ref.current(state, delta);
      if (s.priority > 0) manual = true;
    }
    if (!gl) scene.updateMatrixWorld();
    else if (!manual) gl.render(scene, state.camera);
  }

  function tick(time: number): void {
    const delta = last ? Math.min((time - last) / 1000, 0.1) : 0;
    last = time;
    advance(delta);
  }

  // 'demand' 模式下只有调了 invalidate 才画下一帧；其它模式它什么都不做
  function invalidate(): void {
    if (frameloop !== 'demand' || raf || disposed || !gl) return;
    raf = requestAnimationFrame((t) => {
      raf = 0;
      tick(t);
    });
  }

  function fitCamera(): void {
    const cam = state.camera as any, { width, height } = state.size;
    if (cam.manual) return;
    if (cam.isPerspectiveCamera) cam.aspect = width / height;
    else if (cam.isOrthographicCamera) {
      cam.left = -width / 2; cam.right = width / 2;
      cam.top = height / 2; cam.bottom = -height / 2;
    }
    cam.updateProjectionMatrix?.();
  }

  function resize(): void {
    const width = measure!.clientWidth || 1, height = measure!.clientHeight || 1;
    state.size = { width, height };
    const dpr = options.dpr ?? [1, 2];
    gl.setPixelRatio?.(Array.isArray(dpr) ? clamp(window.devicePixelRatio, dpr[0], dpr[1]) : dpr);
    gl.setSize(width, height, false);
    fitCamera();
    notify();
    if (frameloop === 'demand') { // setSize 会清空画布，立刻补一帧免得闪
      cancelAnimationFrame(raf);
      raf = 0;
      advance(0);
    }
  }

  const events = createEvents(root, options);
  state.events = events;
  let observer: ResizeObserver | null = null;
  if (!headless) {
    (canvas as any).__qi3d = state; // 调试入口：控制台里 document.querySelector('canvas').__qi3d
    events.connect(canvas!);
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(measure!);
    if (frameloop === 'always') gl.setAnimationLoop(tick);
    options.onCreated?.(state);
  }

  const tree = createTree(root, scene);

  return {
    state,
    render(element: QiNode) {
      tree.render(element);
      invalidate();
      return this;
    },
    unmount() {
      disposed = true;
      tree.unmount();
      events.disconnect();
      observer?.disconnect();
      if (raf) cancelAnimationFrame(raf);
      gl?.setAnimationLoop?.(null);
      if (ownGl) gl.dispose();
      if (ownCanvas) canvas!.remove();
    },
  };
}
