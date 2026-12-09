// 基准场景：同一份场景代码，分别喂给改之前和改之后的 qi3d。只用公开接口，所以两边跑的是同样的写法。
// 每个场景：prepare() 不计时，run() 计时，cleanup() 不计时。once 为真表示 run 只能跑一次（挂载、卸载），每次取样都重新 prepare。
import * as THREE from 'three';

type Any = any; // 两个版本的模块都往里传，这里不对它们的类型
export interface Scenario {
  id: string;
  title: string;
  once?: boolean;
  /** 量的是跑起来之后的一次（一帧、一次指针移动）：每次取样先空跑一次，再连做几次取平均 */
  steady?: boolean;
  prepare(): Any;
  run(state: Any): void;
  cleanup?(state: Any): void;
}

const GEO = new THREE.BoxGeometry(1, 1, 1);
const MAT = new THREE.MeshBasicMaterial();

// 链表做的假文档：插入、移除、取下一个兄弟都是 O(1)，和真的 DOM 一个量级，免得把假文档自己的开销算进去
class FakeNode {
  parentNode: FakeNode | null = null;
  nextSibling: FakeNode | null = null;
  previousSibling: FakeNode | null = null;
  firstChild: FakeNode | null = null;
  lastChild: FakeNode | null = null;
  attrs: Record<string, string> = {};
  style: Record<string, string> = {};
  textContent = '';
  ownerDocument: Any;
  tagName: string;
  constructor(ownerDocument: Any, tagName: string) {
    this.ownerDocument = ownerDocument;
    this.tagName = tagName;
  }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  removeAttribute(k: string) { delete this.attrs[k]; }
  addEventListener() {}
  remove() {
    const p = this.parentNode;
    if (!p) return;
    if (this.previousSibling) this.previousSibling.nextSibling = this.nextSibling;
    else p.firstChild = this.nextSibling;
    if (this.nextSibling) this.nextSibling.previousSibling = this.previousSibling;
    else p.lastChild = this.previousSibling;
    this.parentNode = this.nextSibling = this.previousSibling = null;
  }
  insertBefore(node: FakeNode, before: FakeNode | null) {
    node.remove();
    node.parentNode = this;
    node.nextSibling = before;
    node.previousSibling = before ? before.previousSibling : this.lastChild;
    if (node.previousSibling) node.previousSibling.nextSibling = node;
    else this.firstChild = node;
    if (before) before.previousSibling = node;
    else this.lastChild = node;
    return node;
  }
}
const fakeDocument = () => {
  const doc: Any = {};
  doc.createElementNS = (_: string, tag: string) => new FakeNode(doc, tag);
  doc.createElement = (tag: string) => new FakeNode(doc, tag);
  return doc;
};

export function scenarios(api: Any, svg: Any, kit: Any, N: number): Scenario[] {
  const { h, flush } = api;
  const ids = Array.from({ length: N }, (_, i) => i);
  const stage = (options?: Any) => {
    const scene = new THREE.Scene();
    return { scene, root: api.createRoot(scene, options) };
  };

  const Item = ({ x, hot }: Any) => h('mesh', { position: [x, 0, 0], scale: hot ? 2 : 1, geometry: GEO, material: MAT });
  const itemList = () => ids.map((i) => h(Item, { key: i, x: i }));
  const inlineList = () => ids.map((i) => h('mesh', { key: i, position: [i, 0, 0] }, h('boxGeometry', { args: [1, 1, 1] }), h('meshStandardMaterial', { color: '#8fc06a' })));

  // 一个父组件带 N 个子组件，状态在父组件上
  const list = () => {
    const s = stage() as Any;
    const App = () => {
      const [v, set] = api.useState({ tick: 0, hot: 0, shift: 0, order: ids, extra: false });
      s.set = set;
      const out = v.order.map((i: number) => h(Item, { key: i, x: i + v.shift, hot: i === v.hot }));
      if (v.extra) out.push(h(Item, { key: 'extra', x: -1 }));
      return out;
    };
    s.root.render(h(App));
    return s;
  };
  const update = (s: Any, change: (v: Any) => Any) => {
    s.set((v: Any) => ({ ...v, ...change(v) }));
    flush();
  };

  const Spinner = ({ x }: Any) => {
    const ref = api.useRef();
    api.useFrame((_: Any, dt: number) => { ref.current.rotation.y += dt; });
    return h('group', { ref, position: [x, 0, 0] });
  };
  const spinners = () => ids.map((i) => h(Spinner, { key: i, x: i }));

  // 同一个形体的一大片：一个 <Instances>，数据是一个数组
  const spots = (lift: number) => ids.map((i) => ({ position: [i % 100, lift, Math.floor(i / 100)] }));
  const crowd = (items: Any) => h(kit.Instances, { items }, h('boxGeometry'), h('meshBasicMaterial'));
  const instances = () => {
    const s = stage() as Any;
    const App = () => {
      const [items, set] = api.useState(s.first);
      s.set = set;
      return crowd(items);
    };
    s.first = spots(0);
    s.k = 0;
    s.root.render(h(App));
    return s;
  };

  const svgStage = () => {
    const doc = fakeDocument();
    const container = doc.createElement('div');
    return { container, root: svg.createRoot(container) } as Any;
  };
  const rects = (order: number[]) => svg.h('svg', { viewBox: '0 0 100 100' }, order.map((i) => svg.h('rect', { key: i, x: i, y: 0, width: 4, height: 4, fill: '#2f5bea' })));

  return [
    {
      id: 'mount', title: `挂载 ${N} 个组件（各出一个网格）`, once: true,
      prepare: stage,
      run: (s) => s.root.render(itemList()),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'mount-inline', title: `挂载 ${N} 个网格，几何和材质写在里面`, once: true,
      prepare: stage,
      run: (s) => s.root.render(inlineList()),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'unmount', title: `卸载 ${N} 个组件`, once: true,
      prepare: () => { const s = stage(); s.root.render(itemList()); return s; },
      run: (s) => s.root.unmount(),
    },
    {
      id: 'rerender-same', title: `父组件重渲染，${N} 个子组件的属性都没变`,
      prepare: list,
      run: (s) => update(s, (v) => ({ tick: v.tick + 1 })),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'rerender-one', title: `父组件重渲染，${N} 个里只有 2 个变了`,
      prepare: list,
      run: (s) => update(s, (v) => ({ hot: (v.hot + 1) % N })),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'rerender-all', title: `父组件重渲染，${N} 个子组件的位置全变`,
      prepare: list,
      run: (s) => update(s, (v) => ({ shift: v.shift + 1 })),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'keyed-swap', title: `${N} 个带 key 的子组件里对调两个`,
      prepare: list,
      run: (s) => update(s, (v) => {
        const order = v.order.slice();
        [order[1], order[N - 2]] = [order[N - 2], order[1]];
        return { order };
      }),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'keyed-reverse', title: `${N} 个带 key 的子组件整个倒过来`,
      prepare: list,
      run: (s) => update(s, (v) => ({ order: v.order.slice().reverse() })),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'append', title: `${N} 个子组件的末尾加一个 / 去一个`,
      prepare: list,
      run: (s) => update(s, (v) => ({ extra: !v.extra })),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'store-select', title: `store 换选中项，${N} 个组件各自订阅"我是不是被选中"`,
      prepare: () => {
        const s = stage() as Any;
        s.use = api.createStore({ selected: 0 });
        const Row = ({ id }: Any) => {
          const on = s.use((v: Any) => v.selected === id);
          return h('mesh', { scale: on ? 2 : 1, geometry: GEO, material: MAT });
        };
        s.root.render(ids.map((i) => h(Row, { key: i, id: i })));
        return s;
      },
      run: (s) => { s.use.setState({ selected: (s.use.getState().selected + 1) % N }); flush(); },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'store-is', title: `store 换选中项，${N} 个组件各自用 is 订阅（改之前没有 is，只能用选择函数）`,
      prepare: () => {
        const s = stage() as Any;
        s.use = api.createStore({ selected: 0 });
        const Row = ({ id }: Any) => {
          const on = s.use.is ? s.use.is('selected', id) : s.use((v: Any) => v.selected === id);
          return h('mesh', { scale: on ? 2 : 1, geometry: GEO, material: MAT });
        };
        s.root.render(ids.map((i) => h(Row, { key: i, id: i })));
        return s;
      },
      run: (s) => { s.use.setState({ selected: (s.use.getState().selected + 1) % N }); flush(); },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'context', title: `context 的值变了，${N} 个读它的组件重渲染`,
      prepare: () => {
        const s = stage() as Any;
        const Ctx = api.createContext(0);
        const Reader = () => h('group', { scale: 1 + (api.useContext(Ctx) % 2) });
        const readers = ids.map((i) => h(Reader, { key: i })); // 同一批元素引用：父级重渲染时它们不动，只有读 context 的跟着变
        const App = () => {
          const [v, set] = api.useState(0);
          s.set = set;
          return h(Ctx.Provider, { value: v }, readers);
        };
        s.root.render(h(App));
        return s;
      },
      run: (s) => { s.set((v: number) => v + 1); flush(); },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'frame-mount', title: `挂载 ${N} 个用了 useFrame 的组件`, once: true,
      prepare: stage,
      run: (s) => s.root.render(spinners()),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'frame-unmount', title: `卸载 ${N} 个用了 useFrame 的组件`, once: true,
      prepare: () => { const s = stage(); s.root.render(spinners()); return s; },
      run: (s) => s.root.unmount(),
    },
    {
      id: 'frame-advance', title: `推进一帧：${N} 个 useFrame 回调各转一下自己的对象`, steady: true,
      prepare: () => { const s = stage(); s.root.render(spinners()); return s; },
      run: (s) => s.root.state.advance(0.016),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'pointer-move', title: `指针移动一次，场景里 ${N} 个对象带悬停事件`, steady: true,
      prepare: () => {
        const side = Math.ceil(Math.sqrt(N));
        const s = stage({ camera: { position: [0, 0, side * 2], fov: 50 } }) as Any;
        const noop = () => {};
        s.root.render(ids.map((i) => h('mesh', {
          key: i, geometry: GEO, material: MAT, onPointerOver: noop, onPointerOut: noop,
          position: [((i % side) - side / 2) * 1.5, (Math.floor(i / side) - side / 2) * 1.5, 0],
        })));
        s.root.state.advance(0);
        s.root.state.camera.updateMatrixWorld();
        s.k = 0;
        return s;
      },
      run: (s) => { s.k = (s.k + 1) % 40; s.root.state.events.fire('pointermove', s.k * 0.02 - 0.4, s.k * 0.013 - 0.26); },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'inst-mount', title: `<Instances>：挂载 ${N} 个实例`, once: true,
      prepare: () => { const s = stage() as Any; s.items = spots(0); return s; },
      run: (s) => s.root.render(crowd(s.items)),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'inst-one', title: `<Instances>：${N} 个实例里改一个`,
      prepare: instances,
      run: (s) => {
        const k = (s.k = (s.k + 1) % N);
        s.set((list: Any[]) => { const next = list.slice(); next[k] = { position: [k % 100, 1, Math.floor(k / 100)] }; return next; });
        flush();
      },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'inst-all', title: `<Instances>：${N} 个实例全部换位置`,
      prepare: instances,
      run: (s) => { s.set(spots(++s.k)); flush(); },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'svg-mount', title: `SVG：挂载 ${N} 个节点`, once: true,
      prepare: svgStage,
      run: (s) => s.root.render(rects(ids)),
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'svg-reverse', title: `SVG：${N} 个带 key 的节点整个倒过来`,
      prepare: () => { const s = svgStage(); s.order = ids; s.root.render(rects(ids)); return s; },
      run: (s) => { s.order = s.order.slice().reverse(); s.root.render(rects(s.order)); },
      cleanup: (s) => s.root.unmount(),
    },
    {
      id: 'three-floor', title: `参照：不用框架，直接用 three 建 ${N} 个网格`, once: true,
      prepare: () => new THREE.Scene(),
      run: (scene) => {
        for (let i = 0; i < N; i++) {
          const m = new THREE.Mesh(GEO, MAT);
          m.position.set(i, 0, 0);
          scene.add(m);
        }
      },
    },
  ];
}
