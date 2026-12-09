// 为了快而改过的几条路：属性没变就不重渲染、成批卸载、每帧回调的订阅、store 的订阅、讲先后的宿主怎么找插入位置。
// 这里只看结果对不对；快了多少看 bench/。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRoot, createStore, flush, h, memo, suspend, useEffect, useFrame, useState } from '../src/index.ts';
import { createRoot as createSvgRoot, h as s } from '../src/svg/index.ts';

const mount = (el) => {
  const scene = new THREE.Scene();
  const root = createRoot(scene);
  root.render(el);
  return { scene, root };
};

test('属性逐项相同的子组件不跟着父组件重渲染；数组看内容；自己的状态照常', () => {
  const runs = { a: 0, b: 0, c: 0 };
  let bump, poke, setColor;
  const A = ({ position }) => { runs.a++; return h('group', { position }); };
  const B = ({ color }) => { runs.b++; return h('group', { name: color }); };
  const C = () => { runs.c++; const [n, set] = useState(0); poke = set; return h('group', { name: `c${n}` }); };
  function App() {
    const [, set] = useState(0);
    const [color, setC] = useState('red');
    bump = set; setColor = setC;
    return [h(A, { key: 'a', position: [1, 2, 3] }), h(B, { key: 'b', color }), h(C, { key: 'c' })];
  }
  const { scene } = mount(h(App));
  assert.deepEqual(runs, { a: 1, b: 1, c: 1 });
  bump(1); flush();
  assert.deepEqual(runs, { a: 1, b: 1, c: 1 }, '父组件重渲染，三个子组件的属性都没变');
  setColor('blue'); flush();
  assert.deepEqual(runs, { a: 1, b: 2, c: 1 }, '只有属性变了的那个重渲染');
  assert.equal(scene.children[1].name, 'blue');
  poke(1); flush();
  assert.deepEqual(runs, { a: 1, b: 2, c: 2 }, '自己的状态变了照常重渲染');
  assert.equal(scene.children[2].name, 'c1');
});

test('属性个数变了、children 换了都算变；memo 按自己的规矩比', () => {
  const runs = { plain: 0, memo: 0 };
  let set;
  const Plain = ({ children }) => { runs.plain++; return h('group', null, children); };
  const ById = memo(({ item }) => { runs.memo++; return h('group', { name: item.label }); }, (a, b) => a.item.id === b.item.id);
  function App() {
    const [step, setStep] = useState(0);
    set = setStep;
    return [
      h(Plain, { key: 'p', ...(step === 2 ? { extra: undefined } : {}) }, step === 1 ? h('mesh') : null),
      h(ById, { key: 'm', item: { id: step < 3 ? 1 : 2, label: `n${step}` } }),
    ];
  }
  const { scene } = mount(h(App));
  set(1); flush();
  assert.equal(runs.plain, 2, 'children 从无到有');
  assert.equal(scene.children[0].children.length, 1);
  set(2); flush();
  assert.equal(runs.plain, 3, '多了一个属性（哪怕值是 undefined）');
  assert.equal(runs.memo, 1, 'id 没变，memo 说不用重渲染');
  set(3); flush();
  assert.equal(runs.memo, 2);
  assert.equal(scene.children[1].name, 'n3');
});

test('成批卸载：父对象的 children 清干净，removed 事件照发，留下的顺序不变，子树里的对象还连在一起', () => {
  const removed = [];
  let set;
  const Item = ({ id }) => h('group', { name: `g${id}`, ref: (o) => o?.addEventListener('removed', () => removed.push(id)) }, h('mesh', { name: `m${id}` }));
  function App() {
    const [ids, setIds] = useState([0, 1, 2, 3, 4, 5]);
    set = setIds;
    return ids.map((id) => h(Item, { key: id, id }));
  }
  const { scene, root } = mount(h(App));
  const all = [...scene.children];
  set([0, 2, 5]); flush();
  assert.deepEqual(scene.children.map((o) => o.name), ['g0', 'g2', 'g5']);
  assert.deepEqual(removed, [1, 3, 4]);
  assert.equal(all[1].parent, null);
  assert.equal(all[1].children[0].parent, all[1], '整棵子树一起摘走，里面不用再拆');
  assert.equal(all[1].__qi, undefined);
  set([5, 6, 0]); flush();
  assert.deepEqual(scene.children.map((o) => o.name).sort(), ['g0', 'g5', 'g6']);
  root.unmount();
  assert.equal(scene.children.length, 0);
  assert.deepEqual(removed.slice().sort(), [0, 1, 2, 3, 4, 5, 6]);
});

test('卸载后马上读场景：不留已经摘掉的孩子（每帧回调里卸、无渲染器模式下也一样）', () => {
  let set;
  function App() {
    const [on, setOn] = useState(true);
    set = setOn;
    return [h('mesh', { key: 'keep' }), on && h('mesh', { key: 'gone' })];
  }
  const { scene, root } = mount(h(App));
  set(false); flush();
  assert.equal(scene.children.length, 1);
  scene.traverse((o) => assert.ok(o === scene || o.parent)); // 遍历到的都是还挂着的
  root.state.advance(0.016);
  assert.equal(scene.children.length, 1);
});

test('挂起时摘下来的内容当轮就不在场景里；副作用里看到的场景是清过的；args 全变时整批重建、顺序不乱', async () => {
  let open;
  const gate = new Promise((r) => { open = r; });
  const Slow = () => { suspend('fast-paths:slow', () => gate); return h('mesh', { name: 'slow' }); };
  let set, seen = -1;
  function App() {
    const [step, setStep] = useState(0);
    set = setStep;
    useEffect(() => { seen = scene.children.length; });
    return [
      h('group', { key: 'g', name: 'g' }, step === 1 && h(Slow)),
      ...[0, 1, 2, 3].map((i) => step < 3 && h('mesh', { key: i, name: `b${i}` }, h('boxGeometry', { args: [1 + step, 1, 1] }))),
    ];
  }
  const { scene } = mount(h(App));
  assert.equal(scene.children.length, 5);
  set(1); flush();
  assert.equal(scene.children.length, 0, '没人接的挂起：整个内容先摘下来');
  open(); await gate; await new Promise((r) => setTimeout(r, 0)); flush();
  assert.deepEqual(scene.children.map((o) => o.name), ['g', 'b0', 'b1', 'b2', 'b3']);
  assert.equal(scene.children[0].children[0].name, 'slow');
  const before = scene.children.slice(1).map((m) => m.geometry);
  set(2); flush();
  const after = scene.children.slice(1).map((m) => m.geometry);
  assert.ok(after.every((g, i) => g !== before[i] && g.parameters.width === 3), '几何的 args 变了：重建');
  set(3); flush();
  assert.equal(seen, 1, '副作用跑的时候，卸掉的四个已经不在 children 里');
});

test('useFrame：按 priority 由小到大，同一档先订的先跑；这一帧里卸掉的不再跑，新挂的下一帧才跑', () => {
  const log = [];
  let set;
  const Tick = ({ name, priority = 0, onTick }) => { useFrame(() => { log.push(name); onTick?.(); }, priority); return null; };
  function App() {
    const [step, setStep] = useState(0);
    set = setStep;
    return [
      h(Tick, { key: 'a', name: 'a' }),
      h(Tick, { key: 'late', name: 'late', priority: 2 }),
      h(Tick, { key: 'early', name: 'early', priority: -1 }),
      step < 1 && h(Tick, { key: 'b', name: 'b' }),
      h(Tick, { key: 'c', name: 'c', onTick: step === 0 ? () => { set(1); flush(); } : undefined }),
      step < 1 && h(Tick, { key: 'd', name: 'd' }),
      step >= 1 && h(Tick, { key: 'e', name: 'e' }),
    ];
  }
  const { root } = mount(h(App));
  root.state.advance(0.016);
  // c 在自己的回调里把 b、d 卸了、挂上 e：d 排在 c 后面，这一帧不该再跑；e 下一帧才跑
  assert.deepEqual(log, ['early', 'a', 'b', 'c', 'late']);
  log.length = 0;
  root.state.advance(0.016);
  assert.deepEqual(log, ['early', 'a', 'c', 'e', 'late']);
});

test('useFrame：大量订阅又退订之后，剩下的照常跑、次数不多不少', () => {
  let set, count = 0;
  const Tick = () => { useFrame(() => { count++; }); return null; };
  function App() {
    const [n, setN] = useState(200);
    set = setN;
    return Array.from({ length: n }, (_, i) => h(Tick, { key: i }));
  }
  const { root } = mount(h(App));
  set(3); flush();
  root.state.advance(0.016);
  assert.equal(count, 3);
  set(120); flush();
  count = 0;
  root.state.advance(0.016);
  assert.equal(count, 120);
});

test('store：通知途中退订的不再收到，途中新订的下一次才收到；大量退订后名单照常', () => {
  const store = createStore({ n: 0 });
  const log = [];
  const offs = [];
  for (let i = 0; i < 100; i++) offs.push(store.subscribe(() => log.push(i)));
  for (let i = 0; i < 100; i++) if (i !== 7 && i !== 42) offs[i]();
  let offLater;
  const offFirst = store.subscribe(() => {
    log.push('first');
    offLater();
    store.subscribe(() => log.push('new'));
    offFirst();
  });
  offLater = store.subscribe(() => log.push('later'));
  store.setState({ n: 1 });
  assert.deepEqual(log, [7, 42, 'first']);
  log.length = 0;
  store.setState({ n: 2 });
  assert.deepEqual(log, [7, 42, 'new']);
});

test('store：组件按选出来的值决定重不重渲染，卸载就退订', () => {
  const useGame = createStore({ selected: 0, other: 0 });
  const runs = [0, 0, 0];
  let set;
  const Row = ({ i }) => { runs[i]++; const on = useGame((st) => st.selected === i); return h('group', { name: on ? 'on' : 'off' }); };
  function App() {
    const [n, setN] = useState(3);
    set = setN;
    return Array.from({ length: n }, (_, i) => h(Row, { key: i, i }));
  }
  const { scene } = mount(h(App));
  useGame.setState({ other: 1 }); flush();
  assert.deepEqual(runs, [1, 1, 1], '选出来的值没变');
  useGame.setState({ selected: 2 }); flush();
  assert.deepEqual(runs, [2, 1, 2]);
  assert.deepEqual(scene.children.map((o) => o.name), ['off', 'off', 'on']);
  set(2); flush();
  useGame.setState({ selected: 1 }); flush();
  assert.deepEqual(runs, [2, 2, 2], '卸掉的那个不再被叫起来');
});

// ---- 讲先后的宿主：最少的一点假节点 ----
class FakeNode {
  constructor(doc, tag) { Object.assign(this, { ownerDocument: doc, tagName: tag, childNodes: [], parentNode: null, attrs: {} }); }
  insertBefore(node, before) {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    assert.ok(at >= 0, 'insertBefore：before 不是这个节点的子节点');
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
  }
  remove() {
    const p = this.parentNode;
    if (!p) return;
    p.childNodes.splice(p.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {}
  get ids() { return this.childNodes.map((c) => c.attrs.id).join(''); }
}

test('讲先后的宿主：空位、片段、后来才出现的兄弟，插进去的位置都对', () => {
  const doc = { createElementNS: (_, tag) => new FakeNode(doc, tag) };
  const container = new FakeNode(doc, 'div');
  const root = createSvgRoot(container);
  let set;
  const Pair = ({ id }) => [s('g', { key: 1, id: `${id}1` }), s('g', { key: 2, id: `${id}2` })];
  const Maybe = ({ on, id }) => (on ? s('g', { id }) : null);
  function App() {
    const [step, setStep] = useState(0);
    set = setStep;
    return [
      step >= 1 && s('g', { key: 'x', id: 'x' }),
      s(Pair, { key: 'p', id: 'p' }),
      null,
      s(Maybe, { key: 'm', id: 'm', on: step >= 2 }),
      s('g', { key: 'z', id: 'z' }),
      step >= 1 && s(Pair, { key: 'q', id: 'q' }),
    ];
  }
  root.render(s(App));
  assert.equal(container.ids, 'p1p2z');
  set(1); flush();
  assert.equal(container.ids, 'xp1p2zq1q2');
  set(2); flush();
  assert.equal(container.ids, 'xp1p2mzq1q2');
  set(0); flush();
  assert.equal(container.ids, 'p1p2z');
});

test('讲先后的宿主：一次挂很多个兄弟，顺序就是写的顺序', () => {
  const doc = { createElementNS: (_, tag) => new FakeNode(doc, tag) };
  const container = new FakeNode(doc, 'div');
  const root = createSvgRoot(container);
  const ids = Array.from({ length: 300 }, (_, i) => String.fromCharCode(0x4e00 + i));
  const Item = ({ id }) => s('g', { id });
  root.render(ids.map((id, i) => (i % 3 ? s(Item, { key: id, id }) : s('g', { key: id, id }))));
  assert.equal(container.ids, ids.join(''));
  root.render(ids.slice().reverse().map((id, i) => (ids.indexOf(id) % 3 ? s(Item, { key: id, id }) : s('g', { key: id, id }))));
  assert.equal(container.ids, ids.slice().reverse().join(''));
});

test('根卸载时还排着队的更新，不会把内容再挂回来', async () => {
  let open;
  const gate = new Promise((r) => { open = r; });
  const Slow = () => { suspend('fast-paths:unmount', () => gate); return h('mesh'); };
  const { scene, root } = mount([h('group', { key: 'a' }), h(Slow, { key: 's' })]);
  assert.equal(scene.children.length, 0, '根这会儿排着队：等着把挂起的内容摘下来之后的那一轮');
  root.unmount();
  open(); await gate; await new Promise((r) => setTimeout(r, 0)); flush();
  assert.equal(scene.children.length, 0);
});

test('store 比组件活得久：订阅它的组件卸掉以后，store 不再抓着它们（连同整个场景）', async () => {
  const v8 = await import('node:v8');
  const vm = await import('node:vm');
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc');
  const useN = createStore({ n: 0 });
  const kept = (() => {
    const { scene, root } = mount(Array.from({ length: 10 }, (_, i) => h(() => { useN((st) => st.n); return h('group'); }, { key: i })));
    root.unmount();
    return new WeakRef(scene);
  })();
  await new Promise((r) => setTimeout(r, 0)); // 弱引用在建它的这一轮里不会被回收
  gc();
  assert.equal(kept.deref(), undefined, '退订的记号只有十个，还没到清理的数，但它们不能再指着组件');
  assert.equal(useN.getState().n, 0);
  useN.setState({ n: 1 }); // 名单里只剩记号，通知照常走完
});

test('store.is：换选中项只重渲染翻了面的两行；行换了 id、多行问同一个值、卸载都照常', () => {
  const useList = createStore({ selected: 1, other: 0 });
  const runs = new Map();
  const Row = ({ id }) => {
    runs.set(id, (runs.get(id) ?? 0) + 1);
    return h('group', { name: useList.is('selected', id) ? 'on' : 'off' });
  };
  const rows = (ids) => ids.map((id, i) => h(Row, { key: i, id }));
  const { scene, root } = mount(rows([1, 2, 3, 3]));
  const names = () => scene.children.map((c) => c.name).join(',');
  assert.equal(names(), 'on,off,off,off');

  runs.clear();
  useList.setState({ selected: 3 }); flush();
  assert.equal(names(), 'off,off,on,on');
  assert.deepEqual([...runs.keys()].sort(), [1, 3], '2 没被叫醒；问 3 的两行都醒了');

  runs.clear();
  useList.setState({ other: 5 }); flush();
  assert.equal(runs.size, 0, '别的字段变了，谁也不用醒');

  root.render(rows([1, 2, 3, 9])); // 最后一行换了 id
  assert.equal(names(), 'off,off,on,off');
  runs.clear();
  useList.setState({ selected: 9 }); flush();
  assert.equal(names(), 'off,off,off,on');
  assert.deepEqual([...runs.keys()].sort(), [3, 9]);

  root.render(rows([1, 2]));
  runs.clear();
  useList.setState({ selected: 2 }); flush();
  assert.equal(names(), 'off,on');
  assert.deepEqual([...runs.keys()], [2], '卸掉的行不再被叫醒');
  root.unmount();
  useList.setState({ selected: 1 }); flush();
});

test('几何和材质写在属性里：直接交给构造函数，不另建默认的；没写的照旧各有各的', () => {
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  const made = [];
  const { scene } = mount([
    h('mesh', { key: 'a', geometry, material, ref: (o) => o && made.push(o) }),
    h('mesh', { key: 'b' }),
    h('mesh', { key: 'c' }),
    h('points', { key: 'p', geometry }),
    h('mesh', { key: 'child' }, h('sphereGeometry'), h('meshNormalMaterial')),
  ]);
  const [a, b, c, p, child] = scene.children;
  assert.equal(a.geometry, geometry);
  assert.equal(a.material, material);
  assert.ok(b.geometry.isBufferGeometry && b.material.isMeshBasicMaterial);
  assert.notEqual(b.geometry, c.geometry, '没给几何的，每个网格还是自己的一份');
  assert.notEqual(b.material, c.material);
  assert.equal(p.geometry, geometry);
  assert.ok(p.material.isPointsMaterial, '只给了几何：材质还是这个类自己的默认');
  assert.ok(child.geometry.type === 'SphereGeometry' && child.material.isMeshNormalMaterial);
});

test('一批更新里有一个抛了没人接的错：排在它后面的照常更新，它自己之后还能再更新', () => {
  let boom = false, setA, setB;
  const A = () => { const [n, set] = useState(0); setA = set; if (boom) throw new Error('炸'); return h('group', { name: `a${n}` }); };
  const B = () => { const [n, set] = useState(0); setB = set; return h('group', { name: `b${n}` }); };
  const { scene } = mount([h(A, { key: 'a' }), h(B, { key: 'b' })]);
  const logged = [], error = console.error;
  console.error = (e) => logged.push(e.message);
  try {
    boom = true;
    setA(1); setB(1);
    flush();
  } finally {
    console.error = error;
  }
  assert.deepEqual(logged, ['炸']);
  assert.ok(scene.children.some((c) => c.name === 'b1'), 'B 的更新没被连累');
  boom = false;
  setA(2); flush();
  assert.ok(scene.children.some((c) => c.name === 'a2'), 'A 还能再排进队');
  setA(3); setA(4); setB(2); flush(); // 同一个组件连着排两次，只渲染一次，结果是最后那个
  assert.ok(scene.children.some((c) => c.name === 'a4') && scene.children.some((c) => c.name === 'b2'));
});
