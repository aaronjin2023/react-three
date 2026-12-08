// SVG 宿主的测试。Node 里没有 DOM，下面的 Node 只实现宿主用到的那几样；真浏览器里的表现看示例 10。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gsap } from 'gsap';
import { Suspense, createRoot, flush, h, suspend, useState } from '../src/svg/index.js';
import { Draw, Motion, useGsap, useHover } from '../src/svg/kit/index.js';

class Node {
  constructor(doc, tag, ns) {
    Object.assign(this, { ownerDocument: doc, tagName: tag, namespaceURI: ns, childNodes: [], parentNode: null, attrs: {}, listeners: {}, text: '' });
    Object.assign(this, { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, svgOrigin: '' }); // 假节点不是真元素，GSAP 把这几样当普通属性来补
    const css = {};
    this.style = new Proxy(css, { get: (_, k) => (k === 'setProperty' ? (name, v) => void (css[name] = v) : css[k]) });
  }
  get nextSibling() {
    const all = this.parentNode?.childNodes;
    return all ? all[all.indexOf(this) + 1] ?? null : null;
  }
  insertBefore(node, before) {
    node.remove();
    const at = before ? this.childNodes.indexOf(before) : this.childNodes.length;
    assert.ok(at >= 0, 'insertBefore：before 不是这个节点的子节点');
    this.childNodes.splice(at, 0, node);
    node.parentNode = this;
    this.ownerDocument.inserts.push(node.attrs.id ?? node.tagName);
  }
  remove() {
    const p = this.parentNode;
    if (!p) return;
    p.childNodes.splice(p.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  setAttribute(k, v) { this.attrs[k] = v; this.ownerDocument.writes.push(k); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  fire(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
  set textContent(v) { for (const c of this.childNodes.splice(0)) c.parentNode = null; this.text = v; }
  get textContent() { return this.text; }
  get ids() { return this.childNodes.map((c) => c.attrs.id).join(''); }
}

function page() {
  const doc = { inserts: [], writes: [], createElementNS: (ns, tag) => new Node(doc, tag, ns) };
  const container = new Node(doc, 'div', 'html');
  return { doc, container, root: createRoot(container) };
}

test('建节点：SVG 命名空间，属性原样写，数组用逗号连，文字子节点成文字内容', () => {
  const { container, root } = page();
  root.render(
    h('svg', { viewBox: [0, 0, 80, 60] },
      h('circle', { r: 5, 'stroke-width': 2, hidden: false, focusable: true, 'aria-pressed': false, style: { cursor: 'pointer', '--tone': 1 } }),
      h('text', { x: 4 }, '共 ', 3, ' 张')),
  );
  const svg = container.childNodes[0], [circle, text] = svg.childNodes;
  assert.equal(svg.namespaceURI, 'http://www.w3.org/2000/svg');
  assert.equal(svg.attrs.viewBox, '0,0,80,60');
  assert.deepEqual(circle.attrs, { r: '5', 'stroke-width': '2', focusable: '', 'aria-pressed': 'false' });
  assert.equal(circle.style.cursor, 'pointer');
  assert.equal(circle.style['--tone'], 1);
  assert.equal(text.textContent, '共 3 张');
  root.unmount();
  assert.equal(container.childNodes.length, 0);
});

test('重渲染只写变了的属性：GSAP 改过的值不会被没变的属性盖回去', () => {
  const { doc, container, root } = page();
  const view = (r, extra) => h('svg', { viewBox: [0, 0, 80, 60] }, h('circle', { r, style: { opacity: 1 }, ...extra }));
  root.render(view(5, { fill: 'red' }));
  const circle = container.childNodes[0].childNodes[0];
  circle.attrs.transform = 'matrix(1,0,0,1,40,0)'; // 假装是 GSAP 写的
  circle.style.opacity = 0.3;
  doc.writes.length = 0;
  root.render(view(5, { fill: 'red' }));
  assert.deepEqual(doc.writes, [], '内联数组、内联对象内容没变，不该重写');
  root.render(view(8, {}));
  assert.deepEqual(doc.writes, ['r']);
  assert.deepEqual(circle.attrs, { r: '8', transform: 'matrix(1,0,0,1,40,0)' }, 'fill 被拿掉，transform 留着');
  assert.equal(circle.style.opacity, 0.3);
});

test('事件：on 开头的函数接成监听，换函数不重复接；字符串不会变成内联脚本', () => {
  const { container, root } = page();
  const seen = [];
  const view = (tag) => h('rect', { onClick: () => seen.push(tag), onDoubleClick: () => seen.push('双击'), onPointerDown: 'alert(1)', onload: 'alert(2)' });
  root.render(view('一'));
  const rect = container.childNodes[0];
  root.render(view('二'));
  rect.fire('click');
  rect.fire('dblclick');
  rect.fire('pointerdown');
  assert.deepEqual(seen, ['二', '双击']);
  assert.equal(rect.listeners.click.length, 1);
  assert.deepEqual(rect.attrs, {});
  root.render(h('rect', {}));
  rect.fire('click');
  assert.equal(seen.length, 2, '拿掉的处理函数不再触发');
});

test('先后：中途冒出来的节点插在该在的位置，包括组件里的', () => {
  const { container, root } = page();
  let show;
  const Maybe = () => {
    const [on, set] = useState(false);
    show = set;
    return on ? [h('rect', { id: 'b' }), h('rect', { id: 'c' })] : null;
  };
  const view = (first) => h('g', null, first && h('rect', { id: 'a' }), h(Maybe), h('rect', { id: 'd' }));
  root.render(view(false));
  const g = container.childNodes[0];
  assert.equal(g.ids, 'd');
  show(true);
  flush();
  assert.equal(g.ids, 'bcd');
  root.render(view(true));
  assert.equal(g.ids, 'abcd');
});

test('先后：带 key 的节点换了顺序，文档里跟着换；提到最上面只挪那一个', () => {
  const { doc, container, root } = page();
  const view = (order) => h('g', null, [...order].map((id) => h('rect', { key: id, id })), h('rect', { id: 'z' }));
  root.render(view('abcd'));
  const g = container.childNodes[0];
  assert.equal(g.ids, 'abcdz');
  doc.inserts.length = 0;
  root.render(view('bcda'));
  assert.equal(g.ids, 'bcdaz');
  assert.deepEqual(doc.inserts, ['a']);
  root.render(view('dcxab'));
  assert.equal(g.ids, 'dcxabz');
  root.render(view('ba'));
  assert.equal(g.ids, 'baz');
});

test('Suspense：内容回来时接回 fallback 让出的位置，不是末尾', async () => {
  const { container, root } = page();
  let done;
  const ready = new Promise((r) => { done = r; });
  const Late = () => h('rect', { id: suspend('svg-test-late', () => ready) });
  suspend.clear('svg-test-late');
  root.render(h('g', null, h('rect', { id: 'a' }), h(Suspense, { fallback: h('rect', { id: '?' }) }, h(Late)), h('rect', { id: 'z' })));
  const g = container.childNodes[0];
  assert.equal(g.ids, 'a?z');
  done('m');
  await new Promise((r) => setTimeout(r, 0));
  flush();
  assert.equal(g.ids, 'amz');
});

test('useGsap：挂载后跑，deps 变了再跑，卸载时撤销', () => {
  const { root } = page();
  const log = [];
  const Dot = ({ on }) => {
    useGsap(() => {
      log.push(`跑 ${on}`);
      return () => log.push(`撤 ${on}`);
    }, [on]);
    return h('circle', {});
  };
  root.render(h(Dot, { on: false }));
  root.render(h(Dot, { on: false }));
  root.render(h(Dot, { on: true }));
  assert.deepEqual(log, ['跑 false', '跑 true']);
  root.unmount();
  assert.deepEqual(log.slice(2).sort(), ['撤 false', '撤 true']);
});

const finish = (node) => gsap.getTweensOf(node).forEach((t) => t.progress(1));

test('Motion：出场直接在目标上，目标变了才补过去，没变不重来', () => {
  const { container, root } = page();
  const view = (x, extra) => h(Motion, { x, scale: 1, duration: 0.3, ease: 'back.out(2)', id: 'm', ...extra });
  root.render(view(10));
  const g = container.childNodes[0];
  assert.equal(g.tagName, 'g');
  assert.deepEqual([g.x, g.scale, g.attrs.id], [10, 1, 'm']);
  assert.equal(g.svgOrigin, '0 0', '支点定在 <g> 自己的原点');
  assert.equal(gsap.getTweensOf(g).length, 0, '没给 initial 就没有入场动画');
  root.render(view(10, { class: 'hot' }));
  assert.equal(gsap.getTweensOf(g).length, 0, '目标没变，不起补间');
  root.render(view(120));
  const [tween] = gsap.getTweensOf(g);
  assert.deepEqual([tween.vars.x, tween.vars.duration, tween.vars.ease], [120, 0.3, 'back.out(2)']);
  assert.equal('svgOrigin' in tween.vars, false, '支点只在出场时定一次');
  assert.equal(g.x, 10, '还在路上');
  finish(g);
  assert.equal(g.x, 120);
  root.unmount();
  assert.equal(gsap.getTweensOf(g).length, 0, '卸载时补间跟着撤掉');
});

test('Motion：initial 是入场前的起点，没写到的那几样直接在目标上', () => {
  const { container, root } = page();
  root.render(h(Motion, { x: 40, scale: 1, initial: { scale: 0 }, delay: 0.2 }));
  const g = container.childNodes[0];
  assert.deepEqual([g.x, g.scale], [40, 0]);
  assert.equal(gsap.getTweensOf(g)[0].vars.delay, 0.2);
  finish(g);
  assert.equal(g.scale, 1);
  root.unmount();
});

test('Motion：系统设了"减少动态效果"就不补，直接到位', (t) => {
  globalThis.matchMedia = (query) => ({ matches: query.includes('reduce') });
  t.after(() => { delete globalThis.matchMedia; });
  const { container, root } = page();
  root.render(h(Motion, { x: 0 }));
  root.render(h(Motion, { x: 200, duration: 2, delay: 1 }));
  assert.equal(container.childNodes[0].x, 200);
  root.unmount();
});

test('Draw：图形按 0..1 的长度描虚线，progress 变了把偏移补过去；initial 让它出场画一遍', (t) => {
  // Node 里没有 window，GSAP 不启用 attr 插件（还会为此报警告），所以这里只看交给它的目标；真落到属性上在示例 10 里看
  t.mock.method(console, 'warn', () => {});
  const offset = (node) => gsap.getTweensOf(node).map((tween) => tween.vars.attr['stroke-dashoffset']);
  const { container, root } = page();
  const view = (progress) => h('g', null, h(Draw, { tag: 'circle', r: 20, progress }), h(Draw, { d: 'M0 0L9 9', initial: 0 }));
  root.render(view(0));
  const [ring, line] = container.childNodes[0].childNodes;
  assert.deepEqual([ring.tagName, line.tagName], ['circle', 'path']);
  assert.deepEqual(ring.attrs, { r: '20', pathLength: '1', 'stroke-dasharray': '1' });
  assert.deepEqual([offset(ring), offset(line)], [[], [0]], '没给 initial 的不动，给了的从 0 画到 1');
  root.render(view(0.75));
  assert.deepEqual(offset(ring), [0.25]);
  root.unmount();
});

test('useHover：指针进来是 true，出去是 false', () => {
  const { container, root } = page();
  const Spot = () => {
    const [hot, bind] = useHover();
    return h('rect', { id: hot ? 'hot' : 'cold', ...bind });
  };
  root.render(h(Spot));
  const rect = container.childNodes[0];
  rect.fire('pointerenter');
  flush();
  assert.equal(rect.attrs.id, 'hot');
  rect.fire('pointerleave');
  flush();
  assert.equal(rect.attrs.id, 'cold');
});

test('SVG 入口不引 three 也不引 gsap，gsap 只有 SVG 的 kit 引；3D 入口不引 gsap', () => {
  const reach = (entry) => {
    const seen = new Set(), bare = new Set();
    const walk = (url) => {
      if (seen.has(url.href)) return;
      seen.add(url.href);
      for (const [, spec] of readFileSync(url, 'utf8').matchAll(/from\s+'([^']+)'/g)) {
        if (spec.startsWith('.')) walk(new URL(spec, url));
        else bare.add(spec.split('/')[0]);
      }
    };
    walk(new URL(entry, import.meta.url));
    return [...bare];
  };
  assert.deepEqual(reach('../src/svg/index.js'), []);
  assert.deepEqual(reach('../src/svg/kit/index.js'), ['gsap']);
  assert.deepEqual(reach('../src/index.js'), ['three']);
  assert.deepEqual(reach('../src/kit/index.js'), ['three']);
});
