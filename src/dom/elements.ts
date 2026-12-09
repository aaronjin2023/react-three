// DOM 宿主元素的属性类型。
import type { SvgElements, SvgHandlers } from '../svg/elements.ts';
import type { Key, QiNode, RefProp } from '../types.ts';

type Handler<E extends Event, T> = (event: E & { currentTarget: T }) => void;

/** 常用事件带类型。其余 on 开头的属性同样会接成监听（onAnimationEnd → animationend），只是不带类型 */
export interface DomHandlers<T> extends SvgHandlers<T> {
  /** 浏览器原生的 input：每敲一下都来 */
  onInput?: Handler<Event, T>;
  /** 浏览器原生的 change：输入框是失焦或回车时才来，下拉框、勾选框是改了就来 */
  onChange?: Handler<Event, T>;
  onSubmit?: Handler<SubmitEvent, T>;
}

export interface DomProps<T extends Element = HTMLElement> extends DomHandlers<T> {
  ref?: RefProp<T>;
  key?: Key;
  /** 字符串和数字是文本节点，可以和元素混着写 */
  children?: QiNode;
  class?: string;
  /** 写对象时只动声明的那几项；写字符串是整个替换 */
  style?: string | Record<string, string | number | null | undefined>;
  /**
   * 其余属性原样写到元素上：href、aria-label、data-id…… null / false 是去掉，true 是空属性。
   * value、checked、selected 写的是控件现在的值，每次渲染都会对回状态；<select value> 等选项都在了才选。
   */
  [attribute: string]: any;
}

/** 标签就是 HTML 的标签；<svg> 里面写 SVG 的标签 */
export type DomElements =
  { [K in keyof HTMLElementTagNameMap]: DomProps<HTMLElementTagNameMap[K]> } & Omit<SvgElements, keyof HTMLElementTagNameMap>;
