// 协调器：元素树 → 实例树 → 宿主对象（three 场景图、SVG 节点……）。同步递归，状态更新按微任务合批。
// 它不认识任何一种宿主，全靠根带进来的 root.host：
//   createObject(type, props, hostParent)、needsRecreate(prev, next, type)、applyProps(inst, prev, next)、
//   attach(inst, before)、disposeObject(inst, owned)；ordered 为真表示兄弟先后有意义（SVG 的叠放次序）；
//   text 为真表示宿主有文本节点（DOM）；settle(inst)（可选）在一个宿主节点的子节点都落定之后调。
import { Fragment, h, isElement } from './element.js';

/** 首次挂载时的"上一份属性" */
export const EMPTY = Object.freeze({});

export const Suspense = { $$kind: 'suspense' };
export const ErrorBoundary = { $$kind: 'error' };
const Portal = { $$kind: 'portal' };

/** 把子树渲染进别的宿主容器（另一个场景、某个已有的 Object3D、页面上另一个节点） */
export const createPortal = (children, container) => h(Portal, { container }, children);

let current = null;
let hookIndex = 0;
const queue = new Set();
const effects = [];
let scheduled = false;
let flushing = false;

// ---- 给 hooks 用的内部接口 ----
export function currentInstance() {
  if (!current) throw new Error('qi3d: hooks 只能在组件函数执行期间调用');
  return current;
}
export function nextHook(init) {
  const hooks = (current.hooks ??= []);
  const i = hookIndex++;
  if (i >= hooks.length) hooks.push(init());
  return hooks[i];
}
// 副作用先记在组件自己身上，等它的子树协调完再进全局队列：这样一轮里总是子组件先于父组件
export const queueEffect = (inst, hk) => void (inst.fx ??= []).push(hk);

export function schedule(inst) {
  if (!inst.mounted) return;
  inst.dirty = true;
  queue.add(inst);
  if (!scheduled) {
    scheduled = true;
    queueMicrotask(flush);
  }
}

/** 立刻把排队中的更新和副作用跑完（测试、或需要同步读场景时用） */
export function flush() {
  if (flushing) return;
  flushing = true;
  scheduled = false;
  try {
    let rounds = 0;
    runEffects();
    while (queue.size) {
      if (++rounds > 100) {
        queue.clear();
        throw new Error('qi3d: 更新循环超过 100 轮，多半是渲染或副作用里无条件 setState');
      }
      const batch = [...queue].sort((a, b) => a.depth - b.depth);
      queue.clear();
      for (const inst of batch) {
        if (!inst.mounted || !inst.dirty) continue;
        try {
          render(inst);
        } catch (e) {
          handleThrow(inst, e);
        }
        inst.root.invalidate(); // 'demand' 模式：任何重渲染都值得再画一帧
      }
      runEffects();
    }
  } finally {
    flushing = false;
  }
}

// 最近的、内容还没就绪的 Suspense 边界（inst 在它的内容里，而不是 fallback 里）
function blockedBy(inst) {
  for (let child = inst, p = inst.parent; p; child = p, p = p.parent) {
    if (p.type === Suspense && (p.hiding || p.pending?.size) && p.children[0] === child) return p;
  }
  return null;
}

function runEffects() {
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

function commitFx(inst) {
  if (!inst.fx) return;
  for (const hk of inst.fx) effects.push({ inst, hk });
  inst.fx = null;
}

// ---- 渲染 ----
const normalize = (c) => (Array.isArray(c) ? h(Fragment, null, ...c) : isElement(c) ? c : null);
// 有文本节点的宿主：字符串和数字各成一个 '#text' 节点，这样文字能和元素混排
const withText = (c) => (typeof c === 'string' || typeof c === 'number' ? { $$qi: true, type: '#text', key: null, props: { value: String(c) } } : normalize(c));
const isThenable = (e) => e != null && typeof e.then === 'function';

function setRef(ref, value) {
  if (typeof ref === 'function') ref(value);
  else if (ref) ref.current = value;
}

function render(inst) {
  const t = inst.type;
  if (typeof t === 'function') renderComponent(inst);
  else if (t === Suspense) renderSuspense(inst);
  else if (t === ErrorBoundary) renderErrorBoundary(inst);
}

function renderComponent(inst) {
  const prev = current, prevIndex = hookIndex;
  current = inst;
  hookIndex = 0;
  inst.dirty = false;
  let out;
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
    commitFx(inst);
  }
}

// ---- Suspense：槽位 0 是内容，槽位 1 是 fallback ----
// 挂起时内容子树不卸载（组件状态保留），只把它最外层的宿主对象摘下来，换上 fallback。
function suspendOn(inst, promise) {
  if (!inst.suspended) {
    // fallback 里的组件挂起，归更外层的边界管
    let child = inst, b = inst.parent;
    while (b.type !== Suspense || b.children[1] === child) { child = b; b = b.parent; }
    inst.suspended = true;
    inst.boundary = b;
    (b.pending ??= new Set()).add(inst);
    if (!b.hiding && !b.rendering) schedule(b);
  }
  const wake = () => { if (inst.suspended) schedule(inst); };
  promise.then(wake, wake);
}

function resume(inst) {
  const b = inst.boundary;
  inst.suspended = false;
  inst.boundary = null;
  b.pending.delete(inst);
  if (b.mounted && !b.pending.size && (b.hiding || b.deferred) && !b.rendering) schedule(b);
}

function eachTopHost(inst, fn) {
  if (!inst) return;
  if (inst.obj) fn(inst);
  else if (inst.type === Suspense && inst.hiding) eachTopHost(inst.children[1], fn); // 它的内容已经摘下来了
  else for (const c of inst.children) eachTopHost(c, fn);
}

// 这个宿主实例是不是某个"正在显示 fallback"的边界的内容的最外层对象
function isHidden(inst) {
  for (let child = inst, p = inst.parent; p; child = p, p = p.parent) {
    if (p.obj) return false;
    if (p.type === Suspense && p.hiding && p.children[0] === child) return true;
  }
  return false;
}

function hideHost(inst) {
  if (!inst.attached) return;
  inst.detach?.();
  inst.detach = null;
  inst.attached = false;
}
function place(inst) {
  hideHost(inst);
  if (isHidden(inst)) return;
  const { host } = inst.root;
  host.attach(inst, host.ordered ? hostAfter(inst) : null);
}

// ---- 兄弟先后（只有 host.ordered 的宿主才用）----
function firstHost(inst) {
  if (!inst || inst.type === Portal) return null; // Portal 的内容在别的容器里
  if (inst.obj) return inst.attached ? inst.obj : null;
  for (const c of inst.children) {
    const found = firstHost(c);
    if (found) return found;
  }
  return null;
}

// 同一个宿主父级里，排在 inst 后面的第一个已上场的对象；没有就是 null（接到末尾）
function hostAfter(inst) {
  for (let node = inst, p = inst.parent; p; node = p, p = p.parent) {
    const kids = p.children;
    for (let i = kids.indexOf(node) + 1; i < kids.length; i++) {
      const found = firstHost(kids[i]);
      if (found) return found;
    }
    if (p.obj || p.type === Portal) break; // 再往上就是别的宿主父级了
  }
  return null;
}

// 复用的子节点换了先后：从后往前，把它们最外层的对象各自接回该在的位置
function reorder(parent) {
  const tops = [];
  for (const c of parent.children) eachTopHost(c, (inst) => { if (inst.attached) tops.push(inst); });
  for (let i = tops.length - 1; i >= 0; i--) parent.root.host.attach(tops[i], hostAfter(tops[i]));
}

function renderSuspense(inst) {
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
function renderErrorBoundary(inst) {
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

function capture(inst, e) {
  for (const c of inst.children) if (c) unmount(c);
  inst.children = [];
  inst.caught = e;
  inst.reset = () => {
    if (inst.caught !== e) return;
    inst.caught = undefined;
    schedule(inst);
  };
  inst.props.onError?.(e);
}

function renderFallback(inst) {
  let fb = inst.props.fallback;
  if (typeof fb === 'function') fb = fb(inst.caught, inst.reset);
  reconcileChildren(inst, [null, normalize(fb)], inst.hostParent);
}

function handleThrow(inst, e) {
  for (let b = inst.parent; b; b = b.parent) {
    if (b.type !== ErrorBoundary || b.caught !== undefined) continue;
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

function reconcileChildren(parent, raw, hostParent) {
  const toNode = parent.root.host.text ? withText : normalize;
  const next = Array.isArray(raw) ? raw.map(toNode) : [toNode(raw)];
  const old = parent.children;
  const slot = new Array(next.length).fill(null);
  const used = new Set();
  let keyed = null, last = -1, moved = false;

  // 1. 配对：有 key 按 key，没 key 按位置；类型不同不复用
  for (let i = 0; i < next.length; i++) {
    const v = next[i];
    if (!v) continue;
    let m = null, at = i;
    if (v.key != null) {
      if (!keyed) {
        keyed = new Map();
        old.forEach((o, j) => { if (o && o.key != null) keyed.set(o.key, j); });
      }
      at = keyed.get(v.key);
      m = old[at];
    } else {
      const o = old[i];
      if (o && o.key == null) m = o;
    }
    if (m && m.type === v.type && !used.has(m)) {
      used.add(m);
      slot[i] = m;
      if (at < last) moved = true; // 带 key 的复用实例排到了原本在它前面的实例之后
      else last = at;
    }
  }
  // 2. 先卸载没配上的（同一个 attach 槽位换对象时，旧的要先让出来）
  for (const o of old) if (o && !used.has(o)) unmount(o);
  // 3. 更新或挂载。先把 slot 交给 parent：中途出错时已有的实例仍归它管，ErrorBoundary 能卸干净
  parent.children = slot;
  for (let i = 0; i < next.length; i++) {
    const v = next[i];
    if (!v) continue;
    if (slot[i]) update(slot[i], v, slot, i);
    else mount(v, parent, hostParent, slot, i);
  }
  if (moved && parent.root.host.ordered) reorder(parent);
}

function mount(v, parent, hostParent, slot, i) {
  const t = v.type;
  const inst = {
    type: t, key: v.key, props: v.props, vnode: v,
    parent, root: parent.root, depth: parent.depth + 1, hostParent,
    children: [], hooks: null, obj: null, dirty: false, mounted: true, attached: false,
  };
  slot[i] = inst;
  if (typeof t === 'string') {
    inst.obj = inst.root.host.createObject(t, v.props, hostParent);
    inst.obj.__qi = inst;
    inst.root.host.applyProps(inst, EMPTY, v.props);
    place(inst);
    reconcileChildren(inst, v.props.children, inst.obj);
    inst.root.host.settle?.(inst);
    setRef(v.props.ref, inst.obj);
  } else if (typeof t === 'function') {
    renderComponent(inst);
  } else if (t === Suspense) {
    renderSuspense(inst);
  } else if (t === ErrorBoundary) {
    renderErrorBoundary(inst);
  } else if (t === Portal) {
    reconcileChildren(inst, v.props.children, v.props.container);
  } else if (t && t.$$kind === 'provider') {
    inst.subs = new Set();
    reconcileChildren(inst, v.props.children, hostParent);
  } else {
    throw new Error(`qi3d: 无效的元素类型 ${String(t)}`);
  }
}

function update(inst, v, slot, i) {
  if (inst.vnode === v && !inst.dirty) return; // 同一个元素引用：整棵子树不用动
  const prev = inst.props;
  const t = inst.type;
  if (typeof t === 'string') {
    if (inst.root.host.needsRecreate(prev, v.props, t)) {
      // shortcut: args 变了整棵子树重挂（子组件状态会丢）；常变的量放普通 prop，别放 args
      unmount(inst);
      mount(v, inst.parent, inst.hostParent, slot, i);
      return;
    }
    inst.props = v.props;
    inst.vnode = v;
    inst.root.host.applyProps(inst, prev, v.props);
    if (prev.attach !== v.props.attach && typeof v.props.attach !== 'function') place(inst);
    reconcileChildren(inst, v.props.children, inst.obj);
    inst.root.host.settle?.(inst);
    if (prev.ref !== v.props.ref) {
      setRef(prev.ref, null);
      setRef(v.props.ref, inst.obj);
    }
    return;
  }
  if (t === Portal && prev.container !== v.props.container) {
    unmount(inst);
    mount(v, inst.parent, inst.hostParent, slot, i);
    return;
  }
  inst.props = v.props;
  inst.vnode = v;
  if (typeof t === 'function') {
    if (!inst.dirty && t.__memo && t.__memo(prev, v.props)) return;
    renderComponent(inst);
  } else if (t === Suspense) {
    renderSuspense(inst);
  } else if (t === ErrorBoundary) {
    renderErrorBoundary(inst);
  } else if (t === Portal) {
    reconcileChildren(inst, v.props.children, v.props.container);
  } else {
    if (!Object.is(prev.value, v.props.value)) for (const s of inst.subs) schedule(s);
    reconcileChildren(inst, v.props.children, inst.hostParent);
  }
}

function unmount(inst) {
  inst.mounted = false;
  queue.delete(inst);
  if (inst.suspended) resume(inst);
  if (inst.hooks) {
    for (const hk of inst.hooks) {
      if (!hk || typeof hk.cleanup !== 'function' || !hk.$$hook) continue;
      try {
        hk.cleanup();
      } catch (e) {
        console.error(e);
      }
      hk.cleanup = null;
    }
  }
  for (const c of inst.children) if (c) unmount(c);
  inst.children = [];
  const obj = inst.obj;
  if (obj) {
    // 同一个 object 可能已经被另一个 <primitive> 接手（两个 primitive 互换 object），那就不归这个实例收尾
    const owned = obj.__qi === inst;
    setRef(inst.props.ref, null);
    if (owned) {
      hideHost(inst);
      delete obj.__qi;
    }
    inst.root.host.disposeObject(inst, owned);
    inst.root.invalidate();
  }
}

/** 建一棵挂在 container（宿主对象）下的实例树。root 需提供 host（见文件开头）和 invalidate() */
export function createTree(root, container) {
  // 根本身是一个没有 fallback 的 Suspense：没人接的挂起由它兜底
  const inst = {
    type: Suspense, key: null, props: {}, vnode: null,
    parent: null, root, depth: 0, hostParent: container,
    children: [], hooks: null, obj: null, dirty: false, mounted: true,
  };
  return {
    render(element) {
      inst.props = { children: element };
      try {
        renderSuspense(inst);
      } finally {
        flush();
      }
    },
    unmount() {
      unmount(inst);
      inst.mounted = true; // 根可以再次 render
      inst.hiding = false;
      flush();
    },
  };
}
