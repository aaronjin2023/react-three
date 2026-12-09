// SVG 宿主：元素的 type 是 SVG 标签名，props 原样写成属性。协调器通过 root.host 调这里的函数。
import type { Host, Inst, Props } from '../types.ts';

const NS = 'http://www.w3.org/2000/svg';

// 内联数组每次渲染都是新引用；内容没变就当没变，否则会把 GSAP 改出来的值写回去
export const same = (a: unknown, b: unknown): boolean => a === b || (Array.isArray(a) && Array.isArray(b) && String(a) === String(b));

export function setAttr(el: Element, key: string, value: unknown): void {
  // aria-* 的真假是 "true" / "false" 两个字符串，不是"有没有这个属性"
  if (typeof value === 'boolean' && key.startsWith('aria-')) value = String(value);
  if (value == null || value === false) el.removeAttribute(key);
  else el.setAttribute(key, value === true ? '' : String(value)); // 数组用逗号连起来：viewBox={[0, 0, 800, 600]}
}

type Styled = Element & { style: CSSStyleDeclaration & Record<string, any> };
type StyleMap = Record<string, any>;
const setCss = (el: Styled, key: string, value: any) => (key.startsWith('--') ? el.style.setProperty(key, value ?? '') : (el.style[key] = value ?? ''));

// style 写对象时只动声明的那几项，GSAP 写的其它内联样式留着
export function setStyle(el: Element, prev: StyleMap | null, next: StyleMap): void {
  for (const k in next) if (!prev || next[k] !== prev[k]) setCss(el as Styled, k, next[k]);
  for (const k in prev) if (!(k in next)) setCss(el as Styled, k, '');
}

// on 开头的属性一律当事件，只接函数：onPointerDown → pointerdown。字符串不会被写成 onclick="…" 那样的内联脚本
export function setHandler(inst: Inst, key: string, fn: unknown): void {
  const type = key === 'onDoubleClick' ? 'dblclick' : key.slice(2).toLowerCase();
  const table = (inst.handlers ??= {});
  if (!(type in table)) inst.obj.addEventListener(type, (e: Event) => table[type]?.(e)); // 每种事件只接一次，之后换函数只改表
  table[type] = typeof fn === 'function' ? fn : null;
}

// 子节点全是字符串、数字时拼成文字（<text>、<title>）；里面有元素就返回 null，交给协调器
function textOf(children: unknown): string | null {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (!Array.isArray(children)) return null;
  let out: string | null = null;
  for (const c of children) {
    if (c == null || typeof c === 'boolean') continue;
    const t = textOf(c);
    if (t == null) return null;
    out = (out ?? '') + t;
  }
  return out;
}

export const isObject = (v: unknown): v is Record<string, any> => v != null && typeof v === 'object';
const skipped = (key: string) => key === 'children' || key === 'ref';

function applyProps(inst: Inst, prev: Props, next: Props): void {
  const el = inst.obj;
  for (const k in next) {
    const v = next[k];
    if (skipped(k) || same(v, prev[k])) continue;
    if (k.startsWith('on')) setHandler(inst, k, v);
    else if (k === 'style' && isObject(v)) {
      if (!isObject(prev.style)) el.removeAttribute('style');
      setStyle(el, isObject(prev.style) ? prev.style : null, v);
    } else setAttr(el, k, v);
  }
  for (const k in prev) {
    if (skipped(k) || k in next) continue;
    if (k.startsWith('on')) setHandler(inst, k, null);
    else el.removeAttribute(k);
  }
  // shortcut: 文字和元素混着写时文字会丢，要混排就把文字包进 <tspan>；等真有这种需求再给协调器加文本节点
  const text = textOf(next.children);
  if (text !== (inst.text ?? null)) {
    el.textContent = text ?? '';
    inst.text = text;
  }
}

/** 把节点接到宿主父级里 before 之前（null 是末尾）：SVG 里谁在后面谁盖在上面 */
export function attach(inst: Inst, before: Node | null): void {
  const { obj, hostParent: parent } = inst;
  // 已经在位就不动：挪节点会让它丢焦点、重启 CSS 动画
  if (obj.parentNode !== parent || obj.nextSibling !== before) {
    // 同一个父级里换位置优先用 moveBefore，它不丢焦点；老浏览器没有，退回 insertBefore
    if (obj.parentNode === parent && parent.moveBefore) parent.moveBefore(obj, before);
    else parent.insertBefore(obj, before);
  }
  inst.detach = null;
  inst.attached = true;
}

/** 把节点从页面上拿下来 */
export const detach = (inst: Inst): void => inst.obj.remove();

export const createHost = (doc: Document): Host => ({
  ordered: true,
  createObject: (type) => doc.createElementNS(NS, type),
  needsRecreate: () => false,
  applyProps,
  attach,
  detach,
  disposeObject() {},
});
