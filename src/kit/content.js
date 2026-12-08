// 文字标签、网页浮层、大批量实例。
import * as THREE from 'three';
import { h } from '../element.js';
import { useEffect, useFrame, useMemo, useRef, useThree } from '../hooks.js';
import { createRoot as createPage } from '../dom/root.js';

/**
 * 场景里的文字（画在 canvas 贴图上，不需要字体文件）。size 是世界单位的字高。
 * 默认永远面向相机；billboard={false} 变成一块可以摆朝向的平面。
 */
export function Label({
  text, size = 0.3, color = '#ffffff', background, font = '600 64px system-ui, sans-serif',
  padding = 20, radius = 16, billboard = true, ...props
}) {
  const made = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    ctx.font = font;
    const m = ctx.measureText(String(text));
    const textH = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) || 64;
    canvas.width = Math.ceil(m.width + padding * 2);
    canvas.height = Math.ceil(textH + padding * 2);
    ctx.font = font; // 改尺寸会重置上下文
    if (background) {
      ctx.fillStyle = background;
      ctx.beginPath();
      ctx.roundRect(0, 0, canvas.width, canvas.height, radius);
      ctx.fill();
    }
    ctx.fillStyle = color;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(text), padding, padding + m.actualBoundingBoxAscent);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { texture, aspect: canvas.width / canvas.height };
  }, [text, color, background, font, padding, radius]);

  useEffect(() => () => made?.texture.dispose(), [made]);
  if (!made) return null;

  const scale = [made.aspect * size, size, 1];
  return billboard
    ? h('sprite', { scale, ...props }, h('spriteMaterial', { map: made.texture, transparent: true, depthWrite: false }))
    : h('mesh', { scale, ...props },
      h('planeGeometry'),
      h('meshBasicMaterial', { map: made.texture, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
}

const projected = new THREE.Vector3();

/**
 * 跟着 3D 位置走的网页元素（气泡、名牌、按钮）。内容三选一：children 写页面组件（由 qi3d/dom 渲染进浮层），
 * text 给纯文字，element 给一个现成的 DOM 节点。context 不跨进 children，要带的数据走属性或 store。
 * 默认不拦截鼠标；interactive 打开后浮层自己接收点击。
 */
export function Html({ text, element, children, className, style, center = true, interactive = false, ...props }) {
  const { canvas } = useThree();
  const ref = useRef(), page = useRef();
  const el = useMemo(() => (typeof document === 'undefined' ? null : document.createElement('div')), []);

  useEffect(() => {
    const host = canvas?.parentElement;
    if (!el || !host) return;
    host.appendChild(el);
    return () => el.remove();
  }, [el, canvas]);

  useEffect(() => {
    if (!el) return;
    el.className = className ?? '';
    el.style.cssText = `position:absolute;left:0;top:0;will-change:transform;pointer-events:${interactive ? 'auto' : 'none'}`;
    Object.assign(el.style, style);
    if (children != null) {
      (page.current ??= createPage(el)).render(children);
      return;
    }
    if (page.current) { // 内容从组件换成了文字或节点
      page.current.unmount();
      page.current = null;
    }
    if (!element) el.textContent = text ?? '';
    else if (el.firstChild !== element || el.childNodes.length > 1) el.replaceChildren(element); // 没换就别重插：重插会让里面的按钮丢焦点
  });
  useEffect(() => () => page.current?.unmount(), []);

  useFrame((state) => {
    const g = ref.current;
    if (!el || !g) return;
    g.updateWorldMatrix(true, false);
    projected.setFromMatrixPosition(g.matrixWorld).project(state.camera);
    let shown = projected.z > -1 && projected.z < 1;
    // 不可见的，或整棵子树被 Suspense 暂时摘下来的，浮层也跟着藏
    for (let o = g; o && shown; o = o.parent) shown = o.visible && o.__qi?.attached !== false;
    el.style.display = shown ? '' : 'none';
    if (!shown) return;
    const x = (projected.x * 0.5 + 0.5) * state.size.width, y = (-projected.y * 0.5 + 0.5) * state.size.height;
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${center ? ' translate(-50%,-50%)' : ''}`;
  });

  return h('group', { ...props, ref });
}

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/**
 * 成百上千个相同形体，一次绘制：
 * <Instances items={trees} onClick={(e) => pick(e.instanceId)}><coneGeometry /><meshStandardMaterial /></Instances>
 * items 每项：{ position, rotation, scale, color }，都可省。事件里的 e.instanceId 对应 items 的下标。
 */
export function Instances({ items, limit, children, ...props }) {
  const ref = useRef();
  const invalidate = useThree((s) => s.invalidate);
  // 容量按 2 的幂取，items 增减时不必每次重建
  const capacity = limit ?? Math.max(16, 2 ** Math.ceil(Math.log2(items.length || 1)));

  useEffect(() => {
    const mesh = ref.current;
    const n = Math.min(items.length, capacity);
    for (let i = 0; i < n; i++) {
      const it = items[i];
      dummy.position.fromArray(it.position ?? [0, 0, 0]);
      dummy.rotation.fromArray(it.rotation ?? [0, 0, 0]);
      const s = it.scale ?? 1;
      typeof s === 'number' ? dummy.scale.setScalar(s) : dummy.scale.fromArray(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.set(it.color ?? '#ffffff'));
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere(); // 射线检测和视锥裁剪都靠它
    invalidate();
  }, [items, capacity]);

  return h('instancedMesh', { castShadow: true, receiveShadow: true, ...props, ref, args: [undefined, undefined, capacity] }, children);
}
