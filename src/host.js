// three 宿主：把元素的 type / props 落到 three 对象上。协调器通过 root.host 调这里的函数。
import * as THREE from 'three';
import { EMPTY } from './reconciler.js';

const extra = Object.create(null);

/** 注册 three 之外的类，之后可用小驼峰标签：extend({ OrbitControls }) → <orbitControls /> */
export const extend = (classes) => void Object.assign(extra, classes);

const RESERVED = new Set(['children', 'key', 'ref', 'args', 'attach', 'object', 'dispose']);
const EVENT = /^on(Pointer[A-Z]\w*|Click|DoubleClick|ContextMenu|Wheel)$/;

export function createObject(type, props) {
  if (type === 'primitive') {
    if (!props.object) throw new Error('qi3d: <primitive> 需要 object 属性');
    return props.object;
  }
  const name = type[0].toUpperCase() + type.slice(1);
  const Ctor = extra[name] ?? THREE[name];
  if (typeof Ctor !== 'function') {
    throw new Error(`qi3d: 未知元素 <${type}>：three 里没有 ${name}，自定义类请先 extend({ ${name} })`);
  }
  return new Ctor(...(props.args ?? []));
}

/** 构造参数（或 primitive 的 object）变了就得重建对象 */
export function needsRecreate(prev, next, type) {
  if (type === 'primitive') return prev.object !== next.object;
  const a = prev.args ?? [], b = next.args ?? [];
  return a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
}

// 'shadow-mapSize' → [obj.shadow, 'mapSize']
function resolve(obj, key) {
  if (!key.includes('-')) return [obj, key];
  const parts = key.split('-');
  const last = parts.pop();
  let target = obj;
  for (const p of parts) target = target?.[p];
  return [target, last];
}

// 向量、欧拉角、颜色、矩阵这类"可 set 可 copy"的数学对象原地改，不替换引用
const isMath = (v) => v && typeof v.set === 'function' && typeof v.copy === 'function';

export function setProp(obj, key, value) {
  const [target, k] = resolve(obj, key);
  if (target == null) return;
  const cur = target[k];
  if (isMath(cur)) {
    if (value && cur.constructor === value.constructor) cur.copy(value);
    else if (cur.isColor) Array.isArray(value) ? cur.fromArray(value) : cur.set(value);
    else if (Array.isArray(value)) cur.fromArray ? cur.fromArray(value) : cur.set(...value);
    else if (typeof value === 'number') cur.setScalar ? cur.setScalar(value) : cur.set(value);
    else target[k] = value;
  } else if (cur instanceof THREE.Layers && typeof value === 'number') {
    cur.set(value);
  } else {
    // 贴图槽从无到有（或反过来）要重编着色器
    if (target.isMaterial && !!cur !== !!value && (cur?.isTexture || value?.isTexture)) target.needsUpdate = true;
    target[k] = value;
  }
}

// prop 被拿掉时回到默认值：用同样的 args 造一个原始对象来查
function resetProp(inst, key) {
  if (inst.type === 'primitive') return;
  try {
    inst.pristine ??= new inst.obj.constructor(...(inst.props.args ?? []));
  } catch {
    return;
  }
  const [t, k] = resolve(inst.pristine, key);
  if (t != null) setProp(inst.obj, key, t[k]);
}

function setHandler(inst, name, fn) {
  const hs = (inst.handlers ??= {});
  if (typeof fn === 'function') hs[name] = fn;
  else delete hs[name];
  if (!inst.obj.isObject3D) return;
  let any = false;
  for (const _ in hs) { any = true; break; }
  if (any) inst.root.interactive.add(inst.obj);
  else inst.root.interactive.delete(inst.obj);
}

// 内联数组每次渲染都是新引用；内容没变就当没变，否则会把 useFrame、相机控制改出来的值写回去
export const sameValue = (a, b) =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));

export function applyProps(inst, prev, next) {
  const obj = inst.obj;
  let changed = false;
  for (const k in next) {
    if (RESERVED.has(k)) continue;
    const v = next[k];
    if (sameValue(v, prev[k])) continue;
    changed = true;
    if (EVENT.test(k)) setHandler(inst, k, v);
    else if (v === undefined) { if (prev !== EMPTY) resetProp(inst, k); }
    else setProp(obj, k, v);
  }
  for (const k in prev) {
    if (RESERVED.has(k) || k in next) continue;
    changed = true;
    if (EVENT.test(k)) setHandler(inst, k, undefined);
    else resetProp(inst, k);
  }
  if (changed) {
    if (obj.isCamera) obj.updateProjectionMatrix?.();
    inst.root.invalidate();
  }
}

/** 把对象接到宿主父级上，并记下怎么拆 */
export function attach(inst) {
  const { obj, hostParent: parent } = inst;
  let a = inst.props.attach;
  if (a === undefined) {
    a = obj.isBufferGeometry ? 'geometry' : obj.isMaterial ? 'material' : obj.isFog || obj.isFogExp2 ? 'fog' : null;
  }
  inst.detach = null;
  inst.attached = true;
  if (typeof a === 'function') {
    const undo = a(parent, obj);
    inst.detach = typeof undo === 'function' ? undo : null;
  } else if (a) {
    const [target, k] = resolve(parent, a);
    if (target == null) throw new Error(`qi3d: attach="${a}" 在父对象上找不到位置`);
    const had = k in target, before = target[k];
    target[k] = obj;
    inst.detach = () => {
      if (target[k] !== obj) return;
      if (had) target[k] = before;
      else delete target[k]; // 原本没有这个键（如 geometry.attributes.color），不能留一个 undefined
    };
  } else if (obj.isObject3D && parent.isObject3D) {
    // shortcut: 不维护兄弟顺序（three 里顺序基本不影响结果），要严格顺序时用 renderOrder
    parent.add(obj);
    inst.detach = () => parent.remove(obj);
  }
  inst.root.invalidate();
}

/** owned：对象还归这个实例管（没被另一个 <primitive> 接手），才把它从可拾取名单里拿掉 */
export function disposeObject(inst, owned) {
  const obj = inst.obj;
  if (owned) inst.root.interactive.delete(obj);
  if (inst.type !== 'primitive' && inst.props.dispose !== null && typeof obj.dispose === 'function') obj.dispose();
}
