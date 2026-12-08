// 渲染根：渲染器、默认相机、帧循环、尺寸、事件，全部收在一个 createRoot 里。
import * as THREE from 'three';
import { createEvents } from './events.js';
import * as host from './host.js';
import { createTree } from './reconciler.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * createRoot(target, options).render(<App />)
 * target：容器元素（自动建 canvas 并铺满）、canvas，或一个 three 对象（无渲染器模式：嵌进已有 three 应用，或在 Node 里测试）。
 * options：camera（属性对象或相机实例）、orthographic、shadows、dpr、frameloop（'always' | 'demand' | 'never'）、
 *          gl（WebGLRenderer 参数、渲染器实例，或 (canvas) => renderer）、flat（关掉色调映射）、scene、onCreated、onPointerMissed
 */
export function createRoot(target, options = {}) {
  const headless = !!target?.isObject3D;
  let canvas = null, measure = null, ownCanvas = false, ownGl = false, gl = null;
  const scene = headless ? target : options.scene ?? new THREE.Scene();

  if (!headless) {
    if (target instanceof HTMLCanvasElement) {
      canvas = measure = target;
    } else {
      measure = target;
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
      if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
      target.appendChild(canvas);
      ownCanvas = true;
    }
    if (typeof options.gl === 'function') gl = options.gl(canvas);
    else if (options.gl?.render) gl = options.gl;
    else {
      gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, ...options.gl });
      ownGl = true;
      // Neutral 色调映射不改变中低亮度的颜色：写 '#8fc06a' 看到的就是 '#8fc06a'。老版本 three 没有它，退回 ACES
      if (!options.flat) gl.toneMapping = THREE.NeutralToneMapping ?? THREE.ACESFilmicToneMapping;
    }
    if (options.shadows && gl.shadowMap) gl.shadowMap.enabled = true;
  }

  let camera = options.camera;
  if (!camera?.isCamera) {
    camera = options.orthographic
      ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)
      : new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
    camera.position.set(0, 0, 5);
    if (options.orthographic) camera.zoom = 100;
    for (const k in options.camera) host.setProp(camera, k, options.camera[k]);
    if (!options.camera?.rotation && !options.camera?.quaternion) camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  const listeners = new Set();
  let frameSubs = [];
  let frameloop = options.frameloop ?? 'always';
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
    set(partial) {
      Object.assign(state, partial);
      if (partial.camera) fitCamera();
      notify();
      invalidate();
    },
  };

  const root = {
    state,
    host,
    interactive: new Set(),
    invalidate,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    subscribeFrame(ref, priority) {
      const sub = { ref, priority };
      frameSubs = [...frameSubs, sub].sort((a, b) => a.priority - b.priority);
      return () => { frameSubs = frameSubs.filter((s) => s !== sub); };
    },
  };

  function notify() {
    for (const fn of [...listeners]) fn();
  }

  /** 推进一帧：跑 useFrame 回调并渲染。frameloop='never' 或无渲染器模式下由你来调 */
  function advance(delta = 0) {
    state.clock.delta = delta;
    state.clock.elapsedTime += delta;
    let manual = false;
    for (const s of frameSubs) {
      s.ref.current(state, delta);
      if (s.priority > 0) manual = true;
    }
    if (!gl) scene.updateMatrixWorld();
    else if (!manual) gl.render(scene, state.camera);
  }

  function tick(time) {
    const delta = last ? Math.min((time - last) / 1000, 0.1) : 0;
    last = time;
    advance(delta);
  }

  // 'demand' 模式下只有调了 invalidate 才画下一帧；其它模式它什么都不做
  function invalidate() {
    if (frameloop !== 'demand' || raf || disposed || !gl) return;
    raf = requestAnimationFrame((t) => {
      raf = 0;
      tick(t);
    });
  }

  function fitCamera() {
    const cam = state.camera, { width, height } = state.size;
    if (cam.manual) return;
    if (cam.isPerspectiveCamera) cam.aspect = width / height;
    else if (cam.isOrthographicCamera) {
      cam.left = -width / 2; cam.right = width / 2;
      cam.top = height / 2; cam.bottom = -height / 2;
    }
    cam.updateProjectionMatrix?.();
  }

  function resize() {
    const width = measure.clientWidth || 1, height = measure.clientHeight || 1;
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
  let observer = null;
  if (!headless) {
    canvas.__qi3d = state; // 调试入口：控制台里 document.querySelector('canvas').__qi3d
    events.connect(canvas);
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(measure);
    if (frameloop === 'always') gl.setAnimationLoop(tick);
    options.onCreated?.(state);
  }

  const tree = createTree(root, scene);

  return {
    state,
    render(element) {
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
      if (ownCanvas) canvas.remove();
    },
  };
}
