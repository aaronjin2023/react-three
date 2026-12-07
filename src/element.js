// 元素（虚拟节点）：只描述"要什么"，不碰 three 对象。

export const Fragment = (props) => props.children;

const make = (type, key, props) => ({ $$qi: true, type, key: key ?? null, props });

export function h(type, props, ...children) {
  const { key, ...rest } = props || {};
  if (children.length) rest.children = children.length === 1 ? children[0] : children;
  return make(type, key, rest);
}

// JSX 自动运行时入口（jsxImportSource: 'qi3d'）
export function jsx(type, props, key) {
  if (props && 'key' in props) {
    const { key: k, ...rest } = props;
    return make(type, key ?? k, rest);
  }
  return make(type, key, props || {});
}

export const isElement = (v) => v != null && v.$$qi === true;

// 不用构建工具时的写法：const { mesh, boxGeometry } = tags; mesh({ position: [0, 1, 0] }, boxGeometry())
export const tags = new Proxy({}, {
  get: (_, name) => (props, ...children) =>
    isElement(props) || Array.isArray(props) ? h(name, null, props, ...children) : h(name, props, ...children),
});
