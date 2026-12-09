// DOM 宿主的测试。Node 里没有 DOM，下面的假节点只实现宿主用到的那几样；真浏览器里的表现看各个示例的页面控件。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoot, createStore, flush, h, tags, useState } from '../src/dom/index.ts';

const SVG = 'http://www.w3.org/2000/svg';
class Node {
  constructor(tag, ns) {
    Object.assign(this, { tagName: tag, namespaceURI: ns, childNodes: [], parentNode: null, attrs: {}, listeners: {}, style: {} });
    if (tag === 'input') Object.assign(this, { value: '', checked: false });
    if (tag === 'option') this.selected = false;
  }
  get nextSibling() {
    const all = this.parentNode?.childNodes;
    return all ? all[all.indexOf(this) + 1] ?? null : null;
  }
  insertBefore(node, before) {
    node.remove();
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, node);
    node.parentNode = this;
  }
  remove() {
    const p = this.parentNode;
    if (p) p.childNodes.splice(p.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  setAttribute(k, v) { this.attrs[k] = v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  fire(type, event = {}) { for (const fn of this.listeners[type] ?? []) fn(event); }
  /** 像浏览器那样读出来：文字连起来，元素写成 <标签>…</标签> */
  get html() { return this.tagName === '#text' ? this.nodeValue : `<${this.tagName}>${this.childNodes.map((c) => c.html).join('')}</${this.tagName}>`; }
}
// 假的 <select>：value 只有在选项里有的时候才写得进去，和浏览器一样
class Select extends Node {
  #v = '';
  get value() { return this.#v; }
  set value(v) { if (this.childNodes.some((o) => o.attrs.value === v)) this.#v = v; }
}

function page() {
  const make = (tag, ns) => (tag === 'select' ? new Select(tag, ns) : new Node(tag, ns));
  const doc = {
    createElement: (tag) => make(tag, 'html'),
    createElementNS: (ns, tag) => make(tag, ns),
    createTextNode: (text) => Object.assign(new Node('#text', null), { nodeValue: text }),
  };
  const container = Object.assign(new Node('div', 'html'), { ownerDocument: doc });
  return { container, root: createRoot(container) };
}

test('文字和元素混排：各成各的节点，更新时只改那一个文本节点', () => {
  const { container, root } = page();
  const view = (n) => h('p', { className: 'stat' }, '共 ', h('b', null, n), ' 块');
  root.render(view(3));
  const p = container.childNodes[0], [, b] = p.childNodes;
  assert.equal(p.html, '<p>共 <b>3</b> 块</p>');
  assert.equal(p.attrs.class, 'stat');
  root.render(view(4));
  assert.equal(p.html, '<p>共 <b>4</b> 块</p>');
  assert.equal(p.childNodes[1], b, '元素没有重建');
  root.unmount();
  assert.equal(container.childNodes.length, 0);
});

test('命名空间：<svg> 里面是 SVG，<foreignObject> 里面回到 HTML', () => {
  const { container, root } = page();
  root.render(h('div', null, h('svg', null, h('path', { d: 'M0 0' }), h('foreignObject', null, h('span', null, 'x')))));
  const svg = container.childNodes[0].childNodes[0], [path, foreign] = svg.childNodes;
  assert.deepEqual([container.childNodes[0], svg, path, foreign, foreign.childNodes[0]].map((n) => n.namespaceURI), ['html', SVG, SVG, SVG, 'html']);
  root.unmount();
});

test('输入框的 value、勾选框的 checked 写在节点属性上，人改了也会跟回状态', () => {
  const { container, root } = page();
  let set;
  function Field() {
    const [text, setText] = useState('ab');
    set = setText;
    // 只收小写：不合规矩的输入不进状态
    return h('input', { value: text, checked: text === 'ab', onInput: (e) => { if (e.value === e.value.toLowerCase()) setText(e.value); else setText((t) => t + ''); } });
  }
  root.render(h(Field));
  const input = container.childNodes[0];
  assert.equal(input.value, 'ab');
  assert.equal(input.checked, true);
  assert.equal('value' in input.attrs, false, 'value 不写成标签属性');
  input.value = 'abc';
  input.fire('input', input);
  flush();
  assert.equal(input.value, 'abc');
  assert.equal(input.checked, false);
  input.value = 'ABC'; // 状态不收这个值
  set('abc ');
  flush();
  assert.equal(input.value, 'abc ');
  root.unmount();
});

test('<select value>：等选项都在了才选得上，换值也跟着走', () => {
  const { container, root } = page();
  const view = (value) => h('select', { value }, ['low', 'mid', 'high'].map((v) => h('option', { key: v, value: v }, v)));
  root.render(view('mid'));
  const select = container.childNodes[0];
  assert.equal(select.value, 'mid');
  root.render(view('high'));
  assert.equal(select.value, 'high');
  root.unmount();
});

test('store 是跨组件的那条线：一个组件写，另一个组件跟着变；事件换函数不重接', () => {
  const { container, root } = page();
  const useCount = createStore(() => ({ n: 0 }));
  const Readout = () => h('output', null, useCount((s) => s.n));
  const Button = () => {
    const n = useCount((s) => s.n);
    return h('button', { 'aria-pressed': n > 0, onClick: () => useCount.setState({ n: n + 1 }) }, '加一');
  };
  root.render(h('div', null, h(Readout), h(Button)));
  const [output, button] = container.childNodes[0].childNodes;
  button.fire('click');
  flush();
  button.fire('click');
  flush();
  assert.equal(output.html, '<output>2</output>');
  assert.equal(button.attrs['aria-pressed'], 'true');
  assert.equal(button.listeners.click.length, 1);
  root.unmount();
});

test('tags 写法：第一个参数是文字、数字、元素、数组、假值都算孩子，是普通对象才算属性', () => {
  const { container, root } = page();
  const { p, b, i } = tags;
  root.render([p('共 ', b(3), ' 块'), p({ class: 'stat' }, i('斜的')), p(false, [b('甲'), b('乙')]), p()]);
  flush();
  assert.deepEqual(container.childNodes.map((n) => n.html), ['<p>共 <b>3</b> 块</p>', '<p><i>斜的</i></p>', '<p><b>甲</b><b>乙</b></p>', '<p></p>']);
  assert.equal(container.childNodes[1].attrs.class, 'stat');
});

test('<Html> 的 children 是页面组件：由 DOM 宿主渲染进浮层，跟着状态更新，换成文字或卸载时拆掉', async () => {
  const { createRoot: createScene } = await import('../src/index.ts');
  const { Html } = await import('../src/kit/index.ts');
  const doc = {
    createElement: (tag) => Object.assign(new Node(tag, 'html'), { ownerDocument: doc, appendChild(node) { this.insertBefore(node, null); } }),
    createTextNode: (text) => Object.assign(new Node('#text', null), { nodeValue: text }),
  };
  const stubs = {
    document: doc, window: { devicePixelRatio: 1 }, ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: () => 0, cancelAnimationFrame() {},
    HTMLCanvasElement: class { clientWidth = 100; clientHeight = 100; style = {}; parentElement = doc.createElement('div'); addEventListener() {} removeEventListener() {} },
  };
  const saved = Object.fromEntries(Object.keys(stubs).map((k) => [k, globalThis[k]]));
  Object.assign(globalThis, stubs);
  try {
    const canvas = new stubs.HTMLCanvasElement(), host = canvas.parentElement;
    const scene = createScene(canvas, { frameloop: 'never', gl: { render() {}, setSize() {}, setPixelRatio() {}, setAnimationLoop() {} } });
    const Name = ({ name }) => h('b', null, name);
    scene.render(h(Html, null, h(Name, { name: '甲' })));
    flush();
    const [layer] = host.childNodes;
    assert.equal(layer.html, '<div><b>甲</b></div>');
    scene.render(h(Html, null, h(Name, { name: '乙' })));
    flush();
    assert.equal(layer.html, '<div><b>乙</b></div>');
    scene.unmount();
    flush();
    assert.deepEqual([host.childNodes.length, layer.childNodes.length], [0, 0]);
  } finally {
    for (const k in saved) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k]; }
  }
});
