// 元素（虚拟节点）：只描述"要什么"，不碰 three 对象。
import type { Component, ElementType, Key, Props, QiElement, QiNode } from './types.ts';

export const Fragment: Component<{ children?: QiNode }> = (props) => props.children;

const make = (type: any, key: Key | null | undefined, props: Props): QiElement => ({ $$qi: true, type, key: key ?? null, props });

// 逐个拷比 `{ key, ...rest }` 快几倍：后者每次都要走引擎里通用的那条慢路
function withoutKey(props: Props): Props {
  const rest: Props = {};
  for (const k in props) if (k !== 'key') rest[k] = props[k];
  return rest;
}

export function h(type: ElementType, props?: Props | null, ...children: QiNode[]): QiElement {
  const rest: Props = props == null ? {} : 'key' in props ? withoutKey(props) : { ...props };
  if (children.length) rest.children = children.length === 1 ? children[0] : children;
  return make(type, props?.key, rest);
}

// JSX 自动运行时入口（jsxImportSource: 'qi3d'）
export function jsx(type: ElementType, props: Props, key?: Key): QiElement {
  if (props && 'key' in props) return make(type, key ?? props.key, withoutKey(props));
  return make(type, key, props || {});
}

export const isElement = (v: unknown): v is QiElement => v != null && (v as QiElement).$$qi === true;

// 不用构建工具时的写法：const { mesh, boxGeometry } = tags; mesh({ position: [0, 1, 0] }, boxGeometry())
// 第一个参数是普通对象才当属性；元素、数组、文字都算孩子，所以页面上能直接写 p('一段话')
export const tags: Record<string, (props?: Props | QiNode, ...children: QiNode[]) => QiElement> = new Proxy({}, {
  get: (_, name: string) => (props?: Props | QiNode, ...children: QiNode[]) =>
    props === null || typeof props !== 'object' || isElement(props) || Array.isArray(props)
      ? h(name, null, props as QiNode, ...children)
      : h(name, props as Props, ...children),
});
