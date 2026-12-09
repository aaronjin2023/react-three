// DOM 宿主：元素的 type 是 HTML 标签名（<svg> 里面的是 SVG 标签），字符串和数字子节点是文本节点。
// 写属性、样式、事件的规矩和 SVG 宿主是同一套，这里只多三样：命名空间、文本节点、表单控件的现值。
import { attach, detach, isObject, same, setAttr, setHandler, setStyle } from '../svg/host.ts';
import type { Host, Inst, Props } from '../types.ts';

const SVG = 'http://www.w3.org/2000/svg';
// 表单控件现在的值在节点的属性（property）上；写成标签属性（attribute）只改默认值
const LIVE = new Set(['value', 'checked', 'selected', 'indeterminate']);
const ALIAS: Record<string, string> = { className: 'class', htmlFor: 'for' };
const skipped = (key: string) => key === 'children' || key === 'ref';

function setLive(el: any, key: string, value: unknown): void {
  const v = value ?? (key === 'value' ? '' : false);
  if (el[key] !== v) el[key] = v; // 没变就不写：给输入框重写同一个值会把光标甩到末尾
}

function applyProps(inst: Inst, prev: Props, next: Props): void {
  const el = inst.obj;
  if (inst.type === '#text') {
    if (next.value !== prev.value) el.nodeValue = next.value;
    return;
  }
  for (const k in next) {
    const v = next[k];
    if (skipped(k)) continue;
    if (LIVE.has(k) && k in el) setLive(el, k, v); // 每次渲染都对一遍：人改过的控件要跟回状态
    else if (same(v, prev[k])) continue;
    else if (k.startsWith('on')) setHandler(inst, k, v);
    else if (k === 'style' && isObject(v)) {
      if (!isObject(prev.style)) el.removeAttribute('style');
      setStyle(el, isObject(prev.style) ? prev.style : null, v);
    } else setAttr(el, ALIAS[k] ?? k, v);
  }
  for (const k in prev) {
    if (skipped(k) || k in next) continue;
    if (k.startsWith('on')) setHandler(inst, k, null);
    else if (LIVE.has(k) && k in el) setLive(el, k, null);
    else el.removeAttribute(ALIAS[k] ?? k);
  }
}

export const createHost = (doc: Document): Host => ({
  ordered: true,
  text: true,
  createObject(type, props, parent) {
    if (type === '#text') return doc.createTextNode(props.value);
    // <svg> 和它里面的标签建在 SVG 命名空间里；<foreignObject> 里面又回到 HTML
    const svg = type === 'svg' || (parent?.namespaceURI === SVG && parent.tagName !== 'foreignObject');
    return svg ? doc.createElementNS(SVG, type) : doc.createElement(type);
  },
  needsRecreate: () => false,
  applyProps,
  attach,
  detach,
  // <select value> 要等它的 <option> 都在了才选得上
  settle(inst) {
    if (inst.type === 'select' && 'value' in inst.props) setLive(inst.obj, 'value', inst.props.value);
  },
  disposeObject() {},
});
