// 一个画风要交代的东西。每个 packs/<编号>.tsx 的默认导出就是一个 Pack。
import type { QiNode } from 'qi3d';

/** 配色里的十个角色，页面的 --ga-* 变量和场景里的颜色都从这儿取 */
export type Palette = Record<'sky' | 'surface' | 'ink' | 'accent' | 'on-accent' | 'danger' | 'success' | 'mid' | 'night' | 'ground', string>;

/** 一套画风的外观参数 */
export type StyleTokens = {
  style: string;
  palette: Palette;
  /** 字重、衬线与否；font 是这个画风自己指定的字体 */
  type: { weight: number; serif: boolean; font?: string };
  /** 圆角：[按钮, 画面外框]（像素） */
  radii: [number, number];
  border: number;
  shadow: string;
};

export type Pack = {
  /** 地址里 ?style= 后面的编号，也是素材目录名 */
  id: string;
  name: string;
  kind: '3D' | '2.5D' | '2D';
  about: string;
  /** 小场景的标题、一开始的提示、完成时的那句话 */
  title: string;
  hint: string;
  win: string;
  /** 数到几算完成 */
  goal: number;
  /** 这个画风自己的计数写法；不给就是"几 / 几" */
  counter?: (count: number, goal: number) => string;
  tokens: StyleTokens;
  /** 它自己的几条页面样式 */
  css: string;
  Scene: () => QiNode;
};
