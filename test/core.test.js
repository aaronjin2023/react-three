import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
  ErrorBoundary, Fragment, Suspense, createContext, createPortal, createRoot, createStore, extend, flush, h,
  memo, suspend, tags, useContext, useEffect, useFrame, useMemo, useReducer, useRef, useState, useThree,
} from '../src/index.ts';

const mount = (el) => {
  const scene = new THREE.Scene();
  const root = createRoot(scene);
  root.render(el);
  return { scene, root };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

test('宿主元素：建对象、设属性、挂几何和材质', () => {
  const { scene } = mount(
    h('mesh', { position: [1, 2, 3], scale: 2, 'rotation-x': 0.5, name: 'm', castShadow: true },
      h('boxGeometry', { args: [1, 2, 3] }),
      h('meshStandardMaterial', { color: 'red', roughness: 0.2 })),
  );
  const m = scene.children[0];
  assert.ok(m.isMesh);
  assert.deepEqual(m.position.toArray(), [1, 2, 3]);
  assert.deepEqual(m.scale.toArray(), [2, 2, 2]);
  assert.equal(m.rotation.x, 0.5);
  assert.equal(m.castShadow, true);
  assert.equal(m.geometry.parameters.height, 2);
  assert.equal(m.material.color.getHexString(), 'ff0000');
  assert.equal(m.material.roughness, 0.2);
});

test('属性更新是原地改；拿掉的属性回到默认值', () => {
  const { scene, root } = mount(h('mesh', { position: [1, 0, 0], visible: false }, h('meshBasicMaterial', { color: 'blue', wireframe: true })));
  const m = scene.children[0], mat = m.material, pos = m.position;
  root.render(h('mesh', { position: [5, 0, 0] }, h('meshBasicMaterial', { color: undefined })));
  assert.equal(scene.children[0], m);
  assert.equal(m.material, mat);
  assert.equal(m.position, pos);
  assert.equal(pos.x, 5);
  assert.equal(m.visible, true);
  assert.equal(mat.wireframe, false);
  assert.equal(mat.color.getHexString(), 'ffffff');
});

test('args 变化会重建对象并释放旧的', () => {
  const { scene, root } = mount(h('mesh', null, h('sphereGeometry', { args: [1] })));
  const g1 = scene.children[0].geometry;
  let disposed = false;
  g1.addEventListener('dispose', () => { disposed = true; });
  root.render(h('mesh', null, h('sphereGeometry', { args: [2] })));
  const g2 = scene.children[0].geometry;
  assert.notEqual(g1, g2);
  assert.equal(g2.parameters.radius, 2);
  assert.ok(disposed);
});

test('attach：字符串路径、函数、场景背景与雾', () => {
  const calls = [];
  const { scene, root } = mount([
    h('color', { attach: 'background', args: ['#102030'] }),
    h('fog', { args: ['#fff', 1, 10] }),
    h('group', null, h('object3D', { attach: (parent, self) => { calls.push('on'); parent.userData.x = self; return () => calls.push('off'); } })),
  ]);
  assert.equal(scene.background.getHexString(), '102030');
  assert.ok(scene.fog.isFog);
  assert.ok(scene.children[0].userData.x.isObject3D);
  root.render(null);
  assert.equal(scene.background, null);
  assert.equal(scene.fog, null);
  assert.deepEqual(calls, ['on', 'off']);
  assert.equal(scene.children.length, 0);
});

test('换材质类型：旧的先让位，新的接上', () => {
  const { scene, root } = mount(h('mesh', null, h('meshBasicMaterial')));
  root.render(h('mesh', null, h('meshStandardMaterial')));
  assert.ok(scene.children[0].material.isMeshStandardMaterial);
});

test('组件、useState、合批更新、条件渲染', async () => {
  let renders = 0, set;
  function App() {
    renders++;
    const [n, setN] = useState(1);
    set = setN;
    return h('group', null, n > 1 && h('mesh', { name: 'extra' }), h('mesh', { name: 'n' + n }));
  }
  const { scene } = mount(h(App));
  const g = scene.children[0], keep = g.children[0];
  assert.equal(g.children.length, 1);
  set(2); set(3); set((v) => v + 1);
  assert.equal(renders, 1);
  await tick();
  assert.equal(renders, 2);
  assert.equal(g.children.length, 2);
  assert.equal(keep.name, 'n4'); // 位置不变的那个被复用
});

test('key：列表重排复用对象和组件状态', () => {
  function Item({ id }) {
    const ref = useRef(Math.random());
    return h('mesh', { name: id, userData: { tag: ref.current } });
  }
  const list = (ids) => h('group', null, ids.map((id) => h(Item, { key: id, id })));
  const { scene, root } = mount(list(['a', 'b', 'c']));
  const before = Object.fromEntries(scene.children[0].children.map((c) => [c.name, c]));
  root.render(list(['c', 'a', 'd']));
  const after = Object.fromEntries(scene.children[0].children.map((c) => [c.name, c]));
  assert.deepEqual(Object.keys(after).sort(), ['a', 'c', 'd']);
  assert.equal(after.a, before.a);
  assert.equal(after.c, before.c);
  assert.equal(before.b.parent, null);
});

test('动态数组不会挤掉后面兄弟的身份', () => {
  let mounts = 0;
  function Tail() {
    useEffect(() => { mounts++; }, []);
    return h('mesh', { name: 'tail' });
  }
  const view = (n) => h('group', null, Array.from({ length: n }, (_, i) => h('mesh', { key: i })), h(Tail));
  const { root } = mount(view(1));
  root.render(view(3));
  root.render(view(0));
  assert.equal(mounts, 1);
});

test('useEffect：依赖、清理、卸载；ref 在副作用执行时已就位', async () => {
  const log = [];
  let set;
  function App() {
    const [n, setN] = useState(0);
    set = setN;
    const ref = useRef();
    useEffect(() => {
      log.push('run' + n + (ref.current?.isMesh ? '+ref' : ''));
      return () => log.push('clean' + n);
    }, [n]);
    useEffect(() => { log.push('once'); }, []);
    return h('mesh', { ref });
  }
  const { root } = mount(h(App));
  set(1);
  await tick();
  root.render(null);
  assert.deepEqual(log, ['run0+ref', 'once', 'clean0', 'run1+ref', 'clean1']);
});

test('useMemo / useReducer / memo', async () => {
  let made = 0, childRenders = 0, dispatch;
  const Child = memo(() => { childRenders++; return h('mesh'); });
  function App() {
    const [s, d] = useReducer((st, a) => (a === 'inc' ? { n: st.n + 1 } : st), { n: 0 });
    dispatch = d;
    useMemo(() => { made++; }, []);
    return h('group', { name: 'n' + s.n }, h(Child, { fixed: 1 }));
  }
  const { scene } = mount(h(App));
  dispatch('inc');
  await tick();
  dispatch('noop'); // 状态没变，不重渲染
  await tick();
  assert.equal(scene.children[0].name, 'n1');
  assert.equal(made, 1);
  assert.equal(childRenders, 1);
});

test('Context：穿过 memo 也能更新，默认值可用', async () => {
  const Theme = createContext('gray');
  const Leaf = () => h('mesh', { name: useContext(Theme) });
  const Middle = memo(() => h(Leaf));
  let set;
  function App() {
    const [c, setC] = useState('red');
    set = setC;
    return h('group', null, h(Theme.Provider, { value: c }, h(Middle)), h(Leaf));
  }
  const { scene } = mount(h(App));
  const [inside, outside] = scene.children[0].children;
  assert.equal(inside.name, 'red');
  assert.equal(outside.name, 'gray');
  set('blue');
  await tick();
  assert.equal(inside.name, 'blue');
});

test('Fragment 与嵌套组件直接挂到最近的宿主父级', () => {
  const Pair = () => h(Fragment, null, h('mesh', { name: 'a' }), h('mesh', { name: 'b' }));
  const { scene } = mount(h('group', null, h(Pair), h('mesh', { name: 'c' })));
  assert.deepEqual(scene.children[0].children.map((c) => c.name).sort(), ['a', 'b', 'c']);
});

test('primitive 不会被释放；createPortal 渲染到别的对象里', () => {
  const geo = new THREE.BoxGeometry();
  let disposed = false;
  geo.addEventListener('dispose', () => { disposed = true; });
  const other = new THREE.Group();
  const { scene, root } = mount([
    h('mesh', null, h('primitive', { object: geo, attach: 'geometry' })),
    createPortal(h('mesh', { name: 'ported' }), other),
  ]);
  assert.equal(scene.children[0].geometry, geo);
  assert.equal(other.children[0].name, 'ported');
  root.render(null);
  assert.equal(disposed, false);
  assert.equal(other.children.length, 0);
});

test('Suspense：加载中显示 fallback，好了换成内容', async () => {
  suspend.clear();
  let release;
  const gate = new Promise((r) => { release = r; });
  const Slow = () => h('mesh', { name: suspend('slow', () => gate) });
  const { scene } = mount(h(Suspense, { fallback: h('mesh', { name: 'loading' }) }, h('group', null, h(Slow))));
  assert.deepEqual(scene.children.map((c) => c.name), ['loading']);
  release('done');
  await tick();
  await tick();
  assert.equal(scene.children.length, 1);
  assert.equal(scene.children[0].children[0].name, 'done');
});

test('没有 Suspense 时由根兜底；更新中途挂起也能接住', async () => {
  suspend.clear();
  let set;
  const Res = ({ id }) => h('mesh', { name: suspend(id, async () => id.toUpperCase()) });
  function App() {
    const [id, setId] = useState('a');
    set = setId;
    return h(Res, { id });
  }
  const { scene } = mount(h(App));
  assert.equal(scene.children.length, 0);
  await tick();
  assert.equal(scene.children[0].name, 'A');
  set('b');
  await tick();
  await tick();
  assert.equal(scene.children.length, 1);
  assert.equal(scene.children[0].name, 'B');
});

test('Suspense：挂起期间兄弟组件状态保留，副作用等恢复后才跑，多个资源并行加载', async () => {
  suspend.clear();
  const gates = {}, started = [], log = [];
  const load = (id) => suspend(id, () => { started.push(id); return new Promise((r) => { gates[id] = r; }); });
  let bump;
  function Counter() {
    const [n, setN] = useState(0);
    bump = setN;
    return h('mesh', { name: 'count' + n });
  }
  function Res({ id }) {
    useEffect(() => { log.push('effect:' + id); }, []);
    return h('mesh', { name: load(id) });
  }
  const { scene } = mount(h(Suspense, { fallback: h('mesh', { name: 'loading' }) }, h(Counter), h(Res, { id: 'x' }), h(Res, { id: 'y' })));
  assert.deepEqual(started.length, 0);
  await tick();
  assert.deepEqual(started, ['x', 'y']); // 没有瀑布
  assert.deepEqual(log, []);
  bump(5); // 内容被摘下来了，但还活着
  await tick();
  assert.deepEqual(scene.children.map((c) => c.name), ['loading']);
  gates.x('X');
  await tick();
  assert.deepEqual(scene.children.map((c) => c.name), ['loading']); // y 还没好
  gates.y('Y');
  await tick();
  await tick();
  assert.deepEqual(scene.children.map((c) => c.name).sort(), ['X', 'Y', 'count5']);
  assert.deepEqual(log.sort(), ['effect:x', 'effect:y']);
});

test('Suspense 包材质：fallback 材质先顶上，贴图好了换真材质', async () => {
  suspend.clear();
  let release;
  const gate = new Promise((r) => { release = r; });
  const Mat = () => h('meshStandardMaterial', { name: suspend('tex', () => gate) });
  const { scene } = mount(h('mesh', null, h(Suspense, { fallback: h('meshBasicMaterial', { name: 'temp' }) }, h(Mat))));
  assert.equal(scene.children[0].material.name, 'temp');
  release('real');
  await tick();
  await tick();
  assert.equal(scene.children[0].material.name, 'real');
});

test('挂起的组件被卸载后边界恢复显示', async () => {
  suspend.clear();
  const Never = () => suspend('never', () => new Promise(() => {}));
  const view = (on) => h(Suspense, { fallback: h('mesh', { name: 'loading' }) }, h('mesh', { name: 'body' }), on && h(Never));
  const { scene, root } = mount(view(true));
  assert.deepEqual(scene.children.map((c) => c.name), ['loading']);
  root.render(view(false));
  flush();
  assert.deepEqual(scene.children.map((c) => c.name), ['body']);
});

test('ErrorBoundary：接住渲染错误，reset 后重试', async () => {
  let broken = true, reset, seen;
  const Bomb = () => { if (broken) throw new Error('boom'); return h('mesh', { name: 'ok' }); };
  const { scene } = mount(h(ErrorBoundary, {
    onError: (e) => { seen = e.message; },
    fallback: (err, r) => { reset = r; return h('mesh', { name: 'err:' + err.message }); },
  }, h(Bomb)));
  assert.equal(scene.children[0].name, 'err:boom');
  assert.equal(seen, 'boom');
  broken = false;
  reset();
  await tick();
  assert.deepEqual(scene.children.map((c) => c.name), ['ok']);
});

test('未知元素给出能看懂的报错', () => {
  assert.throws(() => mount(h('nope')), /未知元素 <nope>/);
});

test('extend 注册自定义类；tags 写法等价于 h', () => {
  class Rocket extends THREE.Object3D { constructor(n) { super(); this.stages = n; } }
  extend({ Rocket });
  const { rocket, mesh, boxGeometry } = tags;
  const { scene } = mount([rocket({ args: [3] }), mesh(boxGeometry())]);
  assert.equal(scene.children[0].stages, 3);
  assert.ok(scene.children[1].geometry.isBufferGeometry);
});

test('useFrame 与 useThree；卸载后不再回调', () => {
  let frames = 0, seen;
  function Spin() {
    const ref = useRef();
    seen = useThree((s) => s.scene);
    useFrame((_, dt) => { frames++; ref.current.rotation.y += dt; });
    return h('mesh', { ref });
  }
  const { scene, root } = mount(h(Spin));
  root.state.advance(0.5);
  root.state.advance(0.5);
  assert.equal(seen, scene);
  assert.equal(scene.children[0].rotation.y, 1);
  root.render(null);
  root.state.advance(0.5);
  assert.equal(frames, 2);
});

test('useThree 在相机切换后重渲染', async () => {
  let cam;
  const Probe = () => { cam = useThree((s) => s.camera); return null; };
  const { root } = mount(h(Probe));
  const next = new THREE.PerspectiveCamera();
  root.state.set({ camera: next });
  await tick();
  assert.equal(cam, next);
});

test('事件：命中、冒泡、stopPropagation、悬停进出、点空', () => {
  const log = [];
  const on = (name) => (e) => log.push(name + (e?.eventObject ? ':' + e.eventObject.name : ''));
  const { root } = mount(
    h('group', { name: 'g', onClick: on('click') },
      h('mesh', {
        name: 'front', position: [0, 0, 1],
        onClick: on('click'), onPointerOver: (e) => { e.stopPropagation(); on('over')(e); }, onPointerOut: on('out'),
        onPointerMissed: on('missed'),
      }, h('boxGeometry')),
      h('mesh', { name: 'back', position: [0, 0, -1], onClick: (e) => { e.stopPropagation(); on('click')(e); }, onPointerOver: on('over') }, h('boxGeometry', { args: [3, 3, 1] }))),
  );
  root.state.advance(0);
  root.state.camera.updateMatrixWorld();
  const { fire } = root.state.events;
  fire('click', 0, 0);
  assert.deepEqual(log, ['click:front', 'click:g', 'click:back']); // back 拦住了自己这次命中的冒泡
  log.length = 0;
  fire('pointermove', 0, 0);
  fire('pointermove', 0.01, 0);
  assert.deepEqual(log, ['over:front']); // front 挡住了 back，且不会反复触发
  log.length = 0;
  fire('pointermove', 0.5, 0); // 移出 front，只剩 back
  assert.deepEqual(log, ['out:front', 'over:back']); // 先出后进
  log.length = 0;
  fire('click', 0.95, 0.95);
  assert.deepEqual(log, ['missed']);
});

test('事件处理函数拿掉后不再参与射线检测', () => {
  const { root } = mount(h('mesh', { onClick() {} }, h('boxGeometry')));
  root.render(h('mesh', null, h('boxGeometry')));
  assert.equal(root.state.events && [...root.state.scene.children].length, 1);
  let hit = false;
  root.render(h('mesh', { onClick: () => { hit = true; } }, h('boxGeometry')));
  root.state.advance(0);
  root.state.camera.updateMatrixWorld();
  root.state.events.fire('click', 0, 0);
  assert.ok(hit);
});

test('不可见或被 Suspense 摘下的对象不接事件', async () => {
  suspend.clear();
  let clicks = 0, release;
  const gate = new Promise((r) => { release = r; });
  const Wait = () => { suspend('gate', () => gate); return null; };
  const view = (visible) => h(Suspense, null,
    h('group', { visible }, h('mesh', { onClick: () => { clicks++; } }, h('boxGeometry'))),
    h(Wait));
  const { root } = mount(view(true));
  root.state.camera.updateMatrixWorld();
  const click = () => { root.state.advance(0); root.state.events.fire('click', 0, 0); };
  click();
  assert.equal(clicks, 0); // 还在加载，内容没上场
  release();
  await tick();
  await tick();
  click();
  assert.equal(clicks, 1);
  root.render(view(false));
  click();
  assert.equal(clicks, 1); // 父级 visible=false
});

test('createStore：选择器没变就不重渲染', async () => {
  const useGame = createStore((set) => ({ score: 0, lives: 3, hit: () => set((s) => ({ lives: s.lives - 1 })) }));
  let renders = 0;
  const Score = () => { renders++; return h('mesh', { name: 's' + useGame((s) => s.score) }); };
  const { scene } = mount(h(Score));
  useGame.getState().hit();
  await tick();
  assert.equal(renders, 1);
  useGame.setState({ score: 7 });
  await tick();
  assert.equal(renders, 2);
  assert.equal(scene.children[0].name, 's7');
  assert.equal(useGame.getState().lives, 2);
});

test('无限更新会报错而不是卡死', () => {
  function Loop() {
    const [n, setN] = useState(0);
    useEffect(() => setN(n + 1));
    return null;
  }
  assert.throws(() => { mount(h(Loop)); flush(); }, /超过 100 轮/);
});

test('hooks 在组件外调用会报错', () => {
  assert.throws(() => useState(0), /只能在组件函数执行期间/);
});
