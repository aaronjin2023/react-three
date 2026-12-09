// 协调器：元素树 → 实例树 → 宿主对象（three 场景图、SVG 节点……）。同步递归，状态更新按微任务合批。
// 它不认识任何一种宿主，全靠根带进来的 root.host（约定见 types.ts 的 Host）。
import { Fragment, isElement } from './element.ts';
import type { Component, Inst, Key, Props, QiElement, QiNode, RefProp, RootLike } from './types.ts';

/** 首次挂载时的"上一份属性" */
export const EMPTY: Props = Object.freeze({});

const HOST = 0, COMPONENT = 1, SUSPENSE = 2, ERROR = 3, PORTAL = 4, PROVIDER = 5;

// 这几个内建组件运行时是标记对象而不是函数；按组件声明，JSX 才能推出属性
export const Suspense = { $$kind: 'suspense' } as unknown as Component<{ fallback?: QiNode; children?: QiNode }>;
export const ErrorBoundary = { $$kind: 'error' } as unknown as Component<{
  fallback?: QiNode | ((error: any, reset: () => void) => QiNode);
  onError?(error: any): void;
  children?: QiNode;
}>;
const Portal = { $$kind: 'portal' };

/** 把子树渲染进别的宿主容器（另一个场景、某个已有的 Object3D、页面上另一个节点） */
export const createPortal = (children: QiNode, container: unknown): QiElement =>
  ({ $$qi: true, type: Portal, key: null, props: { container, children } });

const kindOf = (t: any): number =>
  typeof t === 'string' ? HOST
    : typeof t === 'function' ? COMPONENT
      : t === Suspense ? SUSPENSE
        : t === ErrorBoundary ? ERROR
          : t === Portal ? PORTAL
            : t && t.$$kind === 'provider' ? PROVIDER : -1;

interface EffectHook { effect: () => void | (() => void); cleanup: (() => void) | null; queued: boolean; fresh: boolean }
interface EffectEntry { inst: Inst; hk: EffectHook }

let current: Inst | null = null;
let hookIndex = 0;
// 等着重渲染的组件。在不在队里看 inst.dirty，所以用数组就够了（比 Set 省掉每次入队的哈希和出队时的整份拷贝）
let queue: Inst[] = [];
const effects: EffectEntry[] = [];
let scheduled = false;
let flushing = false;
/** 每轮子节点配对一个号，实例记下自己被哪一轮认领：省掉每轮新建一个"已认领"集合 */
let pass = 0;

// ---- 给 hooks 用的内部接口 ----
export function currentInstance(): Inst {
  if (!current) throw new Error('qi3d: hooks 只能在组件函数执行期间调用');
  return current;
}
export function nextHook<T>(init: () => T): T {
  const hooks = (current!.hooks ??= []);
  const i = hookIndex++;
  if (i >= hooks.length) hooks.push(init());
  return hooks[i];
}
// 副作用先记在组件自己身上，等它的子树协调完再进全局队列：这样一轮里总是子组件先于父组件
export const queueEffect = (inst: Inst, hk: EffectHook): void => void (inst.fx ??= []).push(hk);

export function schedule(inst: Inst): void {
  if (!inst.mounted) return;
  if (!inst.dirty) {
    inst.dirty = true;
    queue.push(inst);
  }
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(flush);
  }
}

const byDepth = (a: Inst, b: Inst) => a.depth - b.depth;

/** 立刻把排队中的更新和副作用跑完（测试、或需要同步读场景时用） */
export function flush(): void {
  if (flushing) return;
  flushing = true;
  scheduled = false;
  try {
    let rounds = 0;
    runEffects();
    while (queue.length) {
      const batch = queue;
      queue = [];
      if (++rounds > 100) {
        for (const inst of batch) inst.dirty = false; // 丢掉的这批得能再排进来
        throw new Error('qi3d: 更新循环超过 100 轮，多半是渲染或副作用里无条件 setState');
      }
      // 由浅到深渲染。多数时候本来就是这个顺序（context 一次叫醒一批同层的组件），那就不用排
      for (let i = 1; i < batch.length; i++) {
        if (batch[i].depth < batch[i - 1].depth) {
          batch.sort(byDepth);
          break;
        }
      }
      let i = 0;
      try {
        for (; i < batch.length; i++) {
          const inst = batch[i];
          if (!inst.mounted || !inst.dirty) continue;
          try {
            render(inst);
          } catch (e) {
            handleThrow(inst, e);
          }
          inst.root.host.sweep?.(); // 这一轮摘掉的对象，赶在副作用之前从父对象里清出去
          inst.root.invalidate(); // 'demand' 模式：任何重渲染都值得再画一帧
        }
      } finally {
        // 没人接的错误抛出去了：出错的那个不再算在队里，还没轮到的放回队里等下一次
        if (i < batch.length) {
          batch[i].dirty = false;
          for (let j = i + 1; j < batch.length; j++) queue.push(batch[j]);
        }
      }
      runEffects();
    }
  } finally {
    flushing = false;
  }
}

// 最近的、内容还没就绪的 Suspense 边界（inst 在它的内容里，而不是 fallback 里）
function blockedBy(inst: Inst): Inst | null {
  for (let child = inst, p = inst.parent; p; child = p, p = p.parent) {
    if (p.kind === SUSPENSE && (p.hiding || p.pending?.size) && p.children[0] === child) return p;
  }
  return null;
}

function runEffects(): void {
  while (effects.length) {
    const batch = effects.splice(0).filter((entry) => {
      if (!entry.inst.mounted) return false;
      const b = blockedBy(entry.inst);
      if (b) (b.deferred ??= []).push(entry); // 内容还没上场：等边界揭开再跑，那时 ref 才都就位
      return !b;
    });
    // 先跑完这一轮所有的清理，再跑新的副作用
    for (const { hk } of batch) {
      if (!hk.cleanup) continue;
      try {
        hk.cleanup();
      } catch (e) {
        console.error(e);
      }
      hk.cleanup = null;
    }
    for (const { inst, hk } of batch) {
      hk.queued = false;
      if (!inst.mounted) continue;
      try {
        const c = hk.effect();
        if (typeof c !== 'function') continue;
        if (inst.mounted) hk.cleanup = c;
        else c(); // 副作用里把自己卸载了：清理不能丢
      } catch (e) {
        console.error(e);
      }
    }
  }
}

function commitFx(inst: Inst): void {
  const fx = inst.fx;
  if (!fx) return;
  for (let i = 0; i < fx.length; i++) effects.push({ inst, hk: fx[i] });
  inst.fx = null;
}

// ---- 渲染 ----
// 数组子节点包成一个 Fragment 元素，直接造，不经 h()：h(Fragment, null, ...c) 在几万个孩子时会把调用栈撑爆
const normalize = (c: unknown): QiElement | null =>
  isElement(c) ? c : Array.isArray(c) ? { $$qi: true, type: Fragment, key: null, props: { children: c } } : null;
// 有文本节点的宿主：字符串和数字各成一个 '#text' 节点，这样文字能和元素混排
const withText = (c: unknown): QiElement | null =>
  typeof c === 'string' || typeof c === 'number' ? { $$qi: true, type: '#text', key: null, props: { value: String(c) } } : normalize(c);
const isThenable = (e: any): e is PromiseLike<unknown> => e != null && typeof e.then === 'function';

function setRef(ref: RefProp<any> | undefined | null, value: unknown): void {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

function render(inst: Inst): void {
  const k = inst.kind;
  if (k === COMPONENT) renderComponent(inst);
  else if (k === SUSPENSE) renderSuspense(inst);
  else if (k === ERROR) renderErrorBoundary(inst);
}

function renderComponent(inst: Inst): void {
  const prev = current, prevIndex = hookIndex;
  current = inst;
  hookIndex = 0;
  inst.dirty = false;
  let out: QiNode;
  try {
    out = inst.type(inst.props);
  } catch (e) {
    if (!isThenable(e)) {
      // 这次渲染作废：它排的副作用不算数，下次渲染重新排
      for (const hk of inst.fx ?? []) { hk.queued = false; hk.fresh = true; }
      inst.fx = null;
      throw e;
    }
    suspendOn(inst, e); // 资源没好：保留原有子树，等 promise 好了从这个组件重渲染
    commitFx(inst);
    return;
  } finally {
    current = prev;
    hookIndex = prevIndex;
  }
  if (inst.suspended) resume(inst);
  try {
    reconcileChildren(inst, out, inst.hostParent);
  } finally {
    if (inst.fx) commitFx(inst);
  }
}

// ---- Suspense：槽位 0 是内容，槽位 1 是 fallback ----
// 挂起时内容子树不卸载（组件状态保留），只把它最外层的宿主对象摘下来，换上 fallback。
function suspendOn(inst: Inst, promise: PromiseLike<unknown>): void {
  if (!inst.suspended) {
    // fallback 里的组件挂起，归更外层的边界管
    let child = inst, b = inst.parent!;
    while (b.kind !== SUSPENSE || b.children[1] === child) { child = b; b = b.parent!; }
    inst.suspended = true;
    inst.boundary = b;
    (b.pending ??= new Set()).add(inst);
    if (!b.hiding && !b.rendering) schedule(b);
  }
  const wake = () => { if (inst.suspended) schedule(inst); };
  promise.then(wake, wake);
}

function resume(inst: Inst): void {
  const b = inst.boundary!;
  inst.suspended = false;
  inst.boundary = null;
  b.pending!.delete(inst);
  if (b.mounted && !b.pending!.size && (b.hiding || b.deferred) && !b.rendering) schedule(b);
}

function eachTopHost(inst: Inst | null | undefined, fn: (inst: Inst) => void): void {
  if (!inst) return;
  if (inst.obj) fn(inst);
  else if (inst.kind === SUSPENSE && inst.hiding) eachTopHost(inst.children[1], fn); // 它的内容已经摘下来了
  else for (const c of inst.children) eachTopHost(c, fn);
}

// 这个宿主实例是不是某个"正在显示 fallback"的边界的内容的最外层对象
function isHidden(inst: Inst): boolean {
  for (let child = inst, p = inst.parent; p; child = p, p = p.parent) {
    if (p.obj) return false;
    if (p.kind === SUSPENSE && p.hiding && p.children[0] === child) return true;
  }
  return false;
}

function hideHost(inst: Inst): void {
  if (!inst.attached) return;
  if (inst.detach) {
    inst.detach();
    inst.detach = null;
  } else inst.root.host.detach(inst);
  inst.attached = false;
}
function place(inst: Inst): void {
  hideHost(inst);
  if (isHidden(inst)) return;
  const { host } = inst.root;
  host.attach(inst, host.ordered ? hostAfter(inst) : null);
}

// ---- 兄弟先后（只有 host.ordered 的宿主才用）----
function firstHost(inst: Inst | null): unknown {
  if (!inst || inst.kind === PORTAL) return null; // Portal 的内容在别的容器里
  if (inst.obj) return inst.attached ? inst.obj : null;
  for (const c of inst.children) {
    const found = firstHost(c);
    if (found) return found;
  }
  return null;
}

// 同一个宿主父级里，排在 inst 后面的第一个已上场的对象；没有就是 null（接到末尾）
function hostAfter(inst: Inst): unknown {
  for (let node = inst, p = inst.parent; p; node = p, p = p.parent) {
    const kids = p.children;
    // p 正在逐个挂子节点时，node 后面到 p.scan 之前全是还没挂的空位，跳过去：不然挂 N 个兄弟要看 N²/2 个空位
    for (let i = Math.max(node.index + 1, p.scan); i < kids.length; i++) {
      const found = firstHost(kids[i]);
      if (found) return found;
    }
    if (p.obj || p.kind === PORTAL) break; // 再往上就是别的宿主父级了
  }
  return null;
}

// 复用的子节点换了先后：从后往前，把它们最外层的对象各自接回该在的位置
function reorder(parent: Inst): void {
  const tops: Inst[] = [];
  for (const c of parent.children) eachTopHost(c, (inst) => { if (inst.attached) tops.push(inst); });
  for (let i = tops.length - 1; i >= 0; i--) parent.root.host.attach(tops[i], hostAfter(tops[i]));
}

function renderSuspense(inst: Inst): void {
  inst.dirty = false;
  inst.rendering = true;
  const content = normalize(inst.props.children);
  const fallback = () => normalize(inst.props.fallback);
  try {
    reconcileChildren(inst, [content, inst.hiding ? fallback() : null], inst.hostParent);
    const waiting = !!inst.pending?.size;
    if (waiting && !inst.hiding) {
      eachTopHost(inst.children[0], hideHost);
      inst.hiding = true;
      reconcileChildren(inst, [content, fallback()], inst.hostParent);
    } else if (!waiting && inst.hiding) {
      reconcileChildren(inst, [content, null], inst.hostParent); // fallback 先让位
      inst.hiding = false;
      eachTopHost(inst.children[0], (i) => { if (!i.attached) place(i); });
    }
    if (!inst.hiding && !inst.pending?.size && inst.deferred) {
      effects.push(...inst.deferred); // 内容上场了，补跑被推迟的副作用
      inst.deferred = null;
    }
  } finally {
    inst.rendering = false;
  }
}

// ---- ErrorBoundary：渲染出错时卸掉内容，换成 fallback(error, reset) ----
function renderErrorBoundary(inst: Inst): void {
  inst.dirty = false;
  if (inst.caught === undefined) {
    try {
      reconcileChildren(inst, [normalize(inst.props.children)], inst.hostParent);
      return;
    } catch (e) {
      capture(inst, e);
    }
  }
  renderFallback(inst);
}

function capture(inst: Inst, e: unknown): void {
  for (const c of inst.children) if (c) unmount(c, false);
  inst.children = [];
  inst.caught = e;
  inst.reset = () => {
    if (inst.caught !== e) return;
    inst.caught = undefined;
    schedule(inst);
  };
  inst.props.onError?.(e);
}

function renderFallback(inst: Inst): void {
  let fb = inst.props.fallback;
  if (typeof fb === 'function') fb = fb(inst.caught, inst.reset);
  reconcileChildren(inst, [null, normalize(fb)], inst.hostParent);
}

function handleThrow(inst: Inst, e: unknown): void {
  for (let b = inst.parent; b; b = b.parent) {
    if (b.kind !== ERROR || b.caught !== undefined) continue;
    capture(b, e);
    try {
      renderFallback(b);
    } catch (e2) {
      handleThrow(b, e2);
    }
    return;
  }
  console.error(e);
}

// 新旧两个节点能不能是同一个实例：类型相同；有 key 的 key 相同，没 key 的对方也得没 key
const pairs = (m: Inst, v: QiElement): boolean => m.type === v.type && (v.key != null ? m.key === v.key : m.key == null);

function reconcileChildren(parent: Inst, raw: unknown, hostParent: any): void {
  const host = parent.root.host;
  const toNode = host.text ? withText : normalize;
  const old = parent.children;

  // 只有一个孩子（组件返回一个元素、宿主元素带一个子元素）是最常见的情况：不建数组、不建表，直接比
  if (!Array.isArray(raw) && old.length <= 1) {
    const v = toNode(raw);
    const m = old.length ? old[0] : null;
    if (m && v && pairs(m, v)) return update(m, v, old, 0);
    if (m) {
      unmount(m, false);
      old[0] = null;
    }
    if (v) {
      if (!old.length) old.push(null);
      mount(v, parent, hostParent, old, 0);
    }
    return;
  }

  const list: unknown[] = Array.isArray(raw) ? raw : [raw];
  const n = list.length;
  const next: (QiElement | null)[] = [];
  const slot: (Inst | null)[] = [];
  const stamp = ++pass;
  let keyed: Map<Key, number> | null = null, last = -1, moved = false, kept = 0;

  // 1. 配对：有 key 按 key，没 key 按位置；类型不同不复用
  for (let i = 0; i < n; i++) {
    const v = toNode(list[i]);
    next.push(v);
    let m: Inst | null = null;
    if (v) {
      let at = i;
      const o = i < old.length ? old[i] : null;
      if (v.key == null) {
        if (o && o.key == null) m = o;
      } else if (o && o.key === v.key) {
        m = o; // 位置没变（绝大多数重渲染）：不用查表，表也就不用建
      } else {
        if (!keyed) {
          keyed = new Map();
          for (let j = 0; j < old.length; j++) {
            const x = old[j];
            if (x && x.key != null) keyed.set(x.key, j);
          }
        }
        const j = keyed.get(v.key);
        if (j !== undefined) {
          at = j;
          m = old[j];
        }
      }
      if (m && m.type === v.type && m.seen !== stamp) {
        m.seen = stamp;
        m.index = i;
        kept++;
        if (at < last) moved = true; // 带 key 的复用实例排到了原本在它前面的实例之后
        else last = at;
      } else m = null;
    }
    slot.push(m);
  }
  // 2. 先卸载没配上的（同一个 attach 槽位换对象时，旧的要先让出来）
  if (kept < old.length) {
    for (let j = 0; j < old.length; j++) {
      const o = old[j];
      if (o && o.seen !== stamp) unmount(o, false);
    }
  }
  // 3. 更新或挂载。先把 slot 交给 parent：中途出错时已有的实例仍归它管，ErrorBoundary 能卸干净
  parent.children = slot;
  let ahead = 0; // 当前位置之后第一个已经有实例的位置
  try {
    for (let i = 0; i < n; i++) {
      const v = next[i];
      if (!v) continue;
      const m = slot[i];
      if (m) update(m, v, slot, i);
      else {
        if (host.ordered) {
          if (ahead <= i) ahead = i + 1;
          while (ahead < n && slot[ahead] === null) ahead++;
          parent.scan = ahead;
        }
        mount(v, parent, hostParent, slot, i);
      }
    }
  } finally {
    parent.scan = 0;
  }
  if (moved && host.ordered) reorder(parent);
}

function mount(v: QiElement, parent: Inst, hostParent: any, slot: (Inst | null)[], i: number): void {
  const t = v.type;
  const kind = kindOf(t);
  if (kind < 0) throw new Error(`qi3d: 无效的元素类型 ${String(t)}`);
  const root = parent.root;
  const inst: Inst = {
    type: t, kind, key: v.key, props: v.props, vnode: v,
    parent, root, depth: parent.depth + 1, hostParent,
    children: [], index: i, scan: 0, seen: 0, hooks: null, fx: null, obj: null, handlers: null, detach: null,
    dirty: false, mounted: true, attached: false, suspended: false,
  };
  slot[i] = inst;
  if (kind === HOST) {
    const host = root.host;
    const obj = (inst.obj = host.createObject(t, v.props, hostParent));
    obj.__qi = inst;
    host.applyProps(inst, EMPTY, v.props);
    place(inst);
    if (v.props.children !== undefined) reconcileChildren(inst, v.props.children, obj);
    host.settle?.(inst);
    if (v.props.ref) setRef(v.props.ref, obj);
  } else if (kind === COMPONENT) {
    renderComponent(inst);
  } else if (kind === SUSPENSE) {
    renderSuspense(inst);
  } else if (kind === ERROR) {
    renderErrorBoundary(inst);
  } else if (kind === PORTAL) {
    reconcileChildren(inst, v.props.children, v.props.container);
  } else {
    inst.subs = new Set();
    reconcileChildren(inst, v.props.children, hostParent);
  }
}

// 内联数组每次渲染都是新引用；内容没变就当没变
const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
};

/** 两份属性逐项相同（数组看内容）。组件是属性和状态的纯函数，属性没变、自己也没被叫醒，就不用再跑一遍 */
export function sameProps(a: Props, b: Props): boolean {
  if (a === b) return true;
  let count = 0;
  for (const k in b) {
    if (!sameValue(a[k], b[k])) return false;
    count++;
  }
  for (const _ in a) count--;
  return count === 0;
}

function update(inst: Inst, v: QiElement, slot: (Inst | null)[], i: number): void {
  if (inst.vnode === v && !inst.dirty) return; // 同一个元素引用：整棵子树不用动
  const prev = inst.props;
  const next = v.props;
  const kind = inst.kind;
  if (kind === HOST) {
    const host = inst.root.host;
    if (host.needsRecreate(prev, next, inst.type)) {
      // shortcut: args 变了整棵子树重挂（子组件状态会丢）；常变的量放普通 prop，别放 args
      unmount(inst, false);
      mount(v, inst.parent!, inst.hostParent, slot, i);
      return;
    }
    inst.props = next;
    inst.vnode = v;
    host.applyProps(inst, prev, next);
    if (prev.attach !== next.attach && typeof next.attach !== 'function') place(inst);
    if (next.children !== undefined || inst.children.length) reconcileChildren(inst, next.children, inst.obj);
    host.settle?.(inst);
    if (prev.ref !== next.ref) {
      setRef(prev.ref, null);
      setRef(next.ref, inst.obj);
    }
    return;
  }
  if (kind === PORTAL && prev.container !== next.container) {
    unmount(inst, false);
    mount(v, inst.parent!, inst.hostParent, slot, i);
    return;
  }
  inst.props = next;
  inst.vnode = v;
  if (kind === COMPONENT) {
    if (!inst.dirty && (inst.type.__memo ?? sameProps)(prev, next)) return;
    renderComponent(inst);
  } else if (kind === SUSPENSE) {
    renderSuspense(inst);
  } else if (kind === ERROR) {
    renderErrorBoundary(inst);
  } else if (kind === PORTAL) {
    reconcileChildren(inst, next.children, next.container);
  } else {
    if (!Object.is(prev.value, next.value)) for (const s of inst.subs!) schedule(s);
    reconcileChildren(inst, next.children, inst.hostParent);
  }
}

/**
 * orphan：它上面有一个宿主对象这一轮也要丢掉，那它自己就不用再从父对象上摘下来了。
 * 卸一整棵子树时只摘最外层那一个，里面的跟着走。
 */
function unmount(inst: Inst, orphan: boolean): void {
  inst.mounted = false;
  if (inst.suspended) resume(inst);
  const hooks = inst.hooks;
  if (hooks) {
    for (let i = 0; i < hooks.length; i++) {
      const hk = hooks[i];
      if (!hk || typeof hk.cleanup !== 'function' || !hk.$$hook) continue;
      try {
        hk.cleanup();
      } catch (e) {
        console.error(e);
      }
      hk.cleanup = null;
    }
  }
  const obj = inst.obj;
  // 同一个 object 可能已经被另一个 <primitive> 接手（两个 primitive 互换 object），那就不归这个实例收尾
  const owned = obj !== null && obj.__qi === inst;
  // <primitive> 的 object 是用的人自己的，卸载后还要接着用：它和它下面的东西照常摘。Portal 的内容在别的容器里，也照常摘
  const below = inst.kind === PORTAL ? false : obj !== null ? owned && inst.type !== 'primitive' : orphan;
  const kids = inst.children;
  for (let i = 0; i < kids.length; i++) {
    const c = kids[i];
    if (c) unmount(c, below);
  }
  inst.children = [];
  if (obj !== null) {
    if (inst.props.ref) setRef(inst.props.ref, null);
    if (owned) {
      if (!orphan || inst.detach || inst.type === 'primitive') hideHost(inst);
      obj.__qi = undefined;
    }
    inst.root.host.disposeObject(inst, owned);
    inst.root.invalidate();
  }
}

/** 建一棵挂在 container（宿主对象）下的实例树。root 需提供 host 和 invalidate() */
export function createTree(root: RootLike, container: unknown) {
  // 根本身是一个没有 fallback 的 Suspense：没人接的挂起由它兜底
  const inst: Inst = {
    type: Suspense, kind: SUSPENSE, key: null, props: {}, vnode: null,
    parent: null, root, depth: 0, hostParent: container,
    children: [], index: 0, scan: 0, seen: 0, hooks: null, fx: null, obj: null, handlers: null, detach: null,
    dirty: false, mounted: true, attached: false, suspended: false,
  };
  return {
    render(element: QiNode): void {
      inst.props = { children: element };
      try {
        renderSuspense(inst);
      } finally {
        root.host.sweep?.();
        flush();
      }
    },
    unmount(): void {
      unmount(inst, false);
      root.host.sweep?.();
      inst.dirty = false; // 排着队的更新不能把刚卸掉的内容再挂回来
      inst.mounted = true; // 根可以再次 render
      inst.hiding = false;
      flush();
    },
  };
}
