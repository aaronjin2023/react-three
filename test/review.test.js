// 回归测试：每一项对应独立代码审查找出、已经修掉的一个问题（R1–R12）。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Suspense, createRoot, flush, h, suspend, useEffect, useFrame, useRef, useState, useThree } from '../src/index.ts';
import { Camera, Instances, Model, Motion, useCursor, useHover } from '../src/kit/index.ts';

const mount = (el, options) => {
  const scene = new THREE.Scene();
  const root = createRoot(scene, options);
  root.render(el);
  return { scene, root };
};
const tick = () => new Promise((r) => setTimeout(r, 0));
const aim = (root) => { root.state.advance(0); root.state.camera.updateMatrixWorld(); return root.state.events.fire; };

// 浏览器环境的最小替身，只为让 createRoot 走"有渲染器 + demand"那条路
function fakeDom() {
  const pending = new Map();
  let id = 0, time = 0;
  const stubs = {
    requestAnimationFrame: (fn) => { pending.set(++id, fn); return id; },
    cancelAnimationFrame: (i) => { pending.delete(i); },
    ResizeObserver: class { observe() {} disconnect() {} },
    window: { devicePixelRatio: 1 },
    HTMLCanvasElement: class {
      clientWidth = 100; clientHeight = 100; style = {};
      addEventListener() {} removeEventListener() {}
      getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; }
    },
  };
  const saved = {};
  for (const k in stubs) { saved[k] = globalThis[k]; globalThis[k] = stubs[k]; }
  return {
    pending,
    canvas: new stubs.HTMLCanvasElement(),
    gl: { render() {}, setSize() {}, setPixelRatio() {}, setAnimationLoop() {} },
    drain(max) { for (let i = 0; i < max && pending.size; i++) { const fns = [...pending.values()]; pending.clear(); time += 16; for (const f of fns) f(time); } },
    restore() { for (const k in saved) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k]; } },
  };
}

// ---- 1. host.js applyProps：数组属性按引用比较，每次重渲染都重新写入 ----

test('R1 内联数组属性的值没变时，重渲染不应覆盖 useFrame 里改出来的位置', async () => {
  let bump;
  function Mover() {
    const ref = useRef();
    const [, set] = useState(0);
    bump = set;
    useFrame((_, dt) => { ref.current.position.x += dt; });
    return h('mesh', { ref, position: [0, 0, 0] });
  }
  const { scene, root } = mount(h(Mover));
  root.state.advance(1);
  root.state.advance(1);
  assert.equal(scene.children[0].position.x, 2);
  bump(1); // 与位置无关的状态
  await tick();
  assert.equal(scene.children[0].position.x, 2);
});

test('R1b 同一机制：父组件重渲染把 <Camera position> 拉回初始机位（OrbitControls 转过的视角丢失）', async () => {
  let bump;
  function App() { const [, set] = useState(0); bump = set; return h(Camera, { position: [0, 5, 5] }); }
  const { root } = mount(h(App));
  root.state.camera.position.set(9, 9, 9); // 相当于控制器把相机挪走了
  bump(1);
  await tick();
  assert.deepEqual(root.state.camera.position.toArray(), [9, 9, 9]);
});

// ---- 2. hooks.js useEffect：只推迟"自己挂起"的组件，边界里其它组件的副作用在内容就绪前就跑 ----

test('R2 Suspense：内容没好之前，边界内祖先组件的挂载副作用不应先跑（此时转发给子组件的 ref 还是空的）', async () => {
  suspend.clear();
  let release;
  const gate = new Promise((r) => { release = r; });
  const log = [];
  const Slow = ({ r }) => h('mesh', { ref: r, name: suspend('review-r2', () => gate) });
  function Owner() {
    const r = useRef();
    useEffect(() => { log.push('owner-effect:' + (r.current?.isMesh ? 'ref' : 'no-ref')); }, []);
    return h(Slow, { r });
  }
  mount(h(Suspense, { fallback: h('mesh', { name: 'loading' }) }, h(Owner)));
  log.push('release');
  release('ok');
  await tick();
  await tick();
  assert.deepEqual(log, ['release', 'owner-effect:ref']);
});

// ---- 3. 一轮提交内副作用的顺序 ----

test('R3 副作用顺序：子组件应先于父组件', () => {
  const log = [];
  const Child = () => { useEffect(() => { log.push('child'); }, []); return null; };
  const Parent = () => { useEffect(() => { log.push('parent'); }, []); return h(Child); };
  mount(h(Parent));
  assert.deepEqual(log, ['child', 'parent']);
});

test('R3b 后果：父组件的挂载副作用里，<Camera ref> 转发的 ref 还没就位', () => {
  let seen = 'unset';
  function App() {
    const cam = useRef();
    useEffect(() => { seen = cam.current; }, []);
    return h(Camera, { ref: cam, makeDefault: false });
  }
  mount(h(App));
  assert.ok(seen?.isCamera, `父组件 effect 里 cam.current 是 ${String(seen)}`);
});

test('R3c 同一轮提交里，应先跑完所有清理，再跑新的副作用', async () => {
  const log = [], sets = {};
  function Item({ id }) {
    const [on, setOn] = useState(id === 'a');
    sets[id] = setOn;
    useEffect(() => { if (!on) return; log.push('acquire:' + id); return () => log.push('release:' + id); }, [on]);
    return null;
  }
  mount([h(Item, { id: 'a' }), h(Item, { id: 'b' })]);
  log.length = 0;
  sets.b(true);
  sets.a(false);
  await tick();
  assert.deepEqual(log, ['release:a', 'acquire:b']);
});

// ---- 4. events.js move()：悬停进出的记账 ----

test('R4 悬停：从 A 直接移到 B，应先 out A 再 over B（现在反过来，共享的 hovered 状态被清空）', async () => {
  const log = [];
  function App() {
    const [hot, setHot] = useState(null);
    return ['a', 'b'].map((id, i) => h('mesh', {
      key: id, name: id + (hot === id ? ':hot' : ''), position: [i ? 1 : -1, 0, 0],
      onPointerOver: () => { log.push('over:' + id); setHot(id); },
      onPointerOut: () => { log.push('out:' + id); setHot(null); },
    }, h('boxGeometry')));
  }
  const { scene, root } = mount(h(App));
  const fire = aim(root);
  fire('pointermove', -0.3, 0);
  fire('pointermove', 0.3, 0);
  await tick();
  assert.deepEqual(
    { log, names: scene.children.map((c) => c.name).sort() },
    { log: ['over:a', 'out:a', 'over:b'], names: ['a', 'b:hot'] },
  );
});

test('R4b 后果：useHover + useCursor，A 直接移到 B 时指针样式丢失，离开后又卡在 pointer', async () => {
  const saved = globalThis.document;
  globalThis.document = { body: { style: { cursor: '' } } };
  try {
    function Hot({ x }) {
      const [hovered, bind] = useHover();
      useCursor(hovered);
      return h('mesh', { ...bind, position: [x, 0, 0] }, h('boxGeometry'));
    }
    const { root } = mount([h(Hot, { x: -1 }), h(Hot, { x: 1 })]);
    const fire = aim(root);
    fire('pointermove', -0.3, 0);
    await tick();
    assert.equal(document.body.style.cursor, 'pointer');
    fire('pointermove', 0.3, 0);
    await tick();
    const overB = document.body.style.cursor;
    fire('pointerleave', 0, 0);
    await tick();
    assert.deepEqual({ overB, afterLeave: document.body.style.cursor }, { overB: 'pointer', afterLeave: '' });
  } finally {
    globalThis.document = saved;
  }
});

test('R4c 悬停只按对象记账：在同一个 InstancedMesh 的两个实例之间移动，没有 out / over', () => {
  const log = [];
  const { root } = mount(h(Instances, {
    items: [{ position: [-1, 0, 0] }, { position: [1, 0, 0] }],
    onPointerOver: (e) => log.push('over:' + e.instanceId),
    onPointerOut: () => log.push('out'),
  }, h('boxGeometry'), h('meshBasicMaterial')));
  const fire = aim(root);
  fire('pointermove', -0.3, 0);
  fire('pointermove', 0.3, 0);
  assert.deepEqual(log, ['over:0', 'out', 'over:1']);
});

// ---- 5. hooks.js useThree：订阅发生在副作用里，订阅之前的 state.set 被漏掉 ----

test('R5 useThree：和 <Camera> 同一批挂载、排在它后面的组件应拿到新相机', async () => {
  let cam;
  const Probe = () => { cam = useThree((s) => s.camera); return null; };
  const { root } = mount([h(Camera, { position: [0, 5, 5] }), h(Probe)]);
  await tick();
  assert.equal(root.state.camera.position.y, 5); // 根状态确实换成了新相机
  assert.ok(cam === root.state.camera, 'Probe 手里还是旧的默认相机，而且不会再重渲染');
});

// ---- 6. demand 模式：只有 kit 组件的目标变了、宿主属性没变时，没人排下一帧 ----

test('R6 frameloop="demand"：Motion 的目标位置变了应该开始过渡', async () => {
  const env = fakeDom();
  try {
    let set;
    function App() {
      const [up, setUp] = useState(false);
      set = setUp;
      return h(Motion, { position: up ? [0, 2, 0] : [0, 0, 0] }, h('mesh'));
    }
    const root = createRoot(env.canvas, { frameloop: 'demand', gl: env.gl });
    root.render(h(App));
    env.drain(20);
    assert.equal(env.pending.size, 0); // 静止下来了
    const g = root.state.scene.children[0];
    set(true);
    await tick();
    const frameRequested = env.pending.size > 0;
    env.drain(300);
    root.unmount();
    assert.deepEqual({ frameRequested, y: g.position.y }, { frameRequested: true, y: 2 });
  } finally {
    env.restore();
  }
});

// ---- 7. root.js unmount：无渲染器模式也调 cancelAnimationFrame ----

test('R7 Node 里（无渲染器模式）root.unmount() 不应抛错', () => {
  const { scene, root } = mount(h('mesh'));
  assert.doesNotThrow(() => root.unmount());
  assert.equal(scene.children.length, 0);
});

// ---- 8. reconciler.js update()：primitive 换 object 是逐个"卸旧挂新"，后卸的会把先挂的摘掉 ----

test('R8 同一父级下两个 primitive 互换 object 后，两个对象都应还在场景里', () => {
  const a = new THREE.Group(), b = new THREE.Group();
  a.name = 'a';
  b.name = 'b';
  const view = (x, y) => [h('primitive', { object: x }), h('primitive', { object: y })];
  const { scene, root } = mount(view(a, b));
  root.render(view(b, a));
  assert.deepEqual(scene.children.map((c) => c.name).sort(), ['a', 'b']);
});

// ---- 9. kit/assets.js Model：每个实例克隆出来的骨架没人释放 ----

test('R9 Model 卸载后，它自己那份克隆骨架的骨骼贴图应被释放', async () => {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(12).fill(0), 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const bone = new THREE.Bone();
  const src = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  src.add(bone);
  src.bind(new THREE.Skeleton([bone]));
  const gltfScene = new THREE.Group();
  gltfScene.add(src);
  const orig = GLTFLoader.prototype.loadAsync;
  GLTFLoader.prototype.loadAsync = async () => ({ scene: gltfScene, animations: [] });
  try {
    const { scene, root } = mount(h(Model, { src: 'review-r9.glb' }));
    await tick();
    await tick();
    const skinned = scene.children[0].children[0];
    assert.ok(skinned.isSkinnedMesh && skinned.skeleton !== src.skeleton); // 是这个实例独有的骨架
    skinned.skeleton.computeBoneTexture(); // 渲染器第一次画它时会做这一步，贴图占显存
    let disposed = false;
    skinned.skeleton.boneTexture.addEventListener('dispose', () => { disposed = true; });
    root.render(null);
    assert.equal(scene.children.length, 0);
    assert.ok(disposed, '骨骼贴图没有被 dispose');
  } finally {
    GLTFLoader.prototype.loadAsync = orig;
  }
});

// ---- 10. host.js attach：原本不存在的槽位，卸下时写回 undefined 而不是删掉 ----

test('R10 条件渲染的 bufferAttribute 拿掉后，geometry.attributes 里不应留下值为 undefined 的键', () => {
  const view = (on) => h('mesh', null, h('bufferGeometry', null,
    on && h('bufferAttribute', { attach: 'attributes-color', args: [new Float32Array(9), 3] })));
  const { scene, root } = mount(view(true));
  const geo = scene.children[0].geometry;
  assert.ok(geo.attributes.color);
  root.render(view(false));
  assert.deepEqual(Object.keys(geo.attributes), []); // 渲染器会 for…in 这个表，遇到 undefined 会崩
});

// ---- 11. hooks.js useEffect：副作用执行过程中组件被卸载，返回的清理函数丢了 ----

test('R11 组件在自己的副作用里（同步）被卸载时，副作用返回的清理函数仍应被调用', () => {
  const log = [];
  let root;
  const A = () => {
    useEffect(() => { log.push('run'); root.render(null); return () => log.push('cleanup'); }, []);
    return null;
  };
  root = createRoot(new THREE.Scene());
  root.render(h(A));
  flush();
  assert.deepEqual(log, ['run', 'cleanup']);
});

// ---- 12. root.js：无渲染器模式下 options.camera 的 fov 没有进投影矩阵（拾取用的是它） ----

test('R12 无渲染器模式：camera 选项里的 fov 应反映到投影矩阵上', () => {
  const { root } = mount(null, { camera: { fov: 90 } });
  const m11 = root.state.camera.projectionMatrix.elements[5]; // 1 / tan(fov / 2)
  assert.ok(Math.abs(m11 - 1) < 1e-6, `fov=90 时应为 1，实际 ${m11}（还是 fov=50 的矩阵）`);
});

// ---- 13. kit useCursor：three 的 OrbitControls 连接时给画布写内联 cursor:auto，设在 body 上的手型被它盖住 ----

test('R13 有画布时 useCursor 把指针样式设在画布上，不再悬停后还原', () => {
  const env = fakeDom();
  const saved = globalThis.document;
  globalThis.document = { body: { style: { cursor: '' } } };
  try {
    env.canvas.style.cursor = 'auto'; // OrbitControls 写的
    const Hot = ({ on }) => { useCursor(on); return null; };
    const root = createRoot(env.canvas, { frameloop: 'never', gl: env.gl });
    root.render(h(Hot, { on: true }));
    const over = env.canvas.style.cursor;
    root.render(h(Hot, { on: false }));
    const after = env.canvas.style.cursor;
    root.unmount();
    assert.deepEqual({ over, after, body: document.body.style.cursor }, { over: 'pointer', after: 'auto', body: '' });
  } finally {
    globalThis.document = saved;
    env.restore();
  }
});
