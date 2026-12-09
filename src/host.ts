// three 宿主：把元素的 type / props 落到 three 对象上。协调器通过 root.host 调这里的函数。
import * as THREE from 'three';
import { EMPTY } from './reconciler.ts';
import type { Inst, Props } from './types.ts';

type Ctor = new (...args: any[]) => any;

const extra: Record<string, Ctor> = Object.create(null);
/** 标签 → 类。查过一次就记下，不用每建一个对象都拼一遍类名 */
let ctors: Record<string, Ctor> = Object.create(null);

/** 注册 three 之外的类，之后可用小驼峰标签：extend({ OrbitControls }) → <orbitControls /> */
export const extend = (classes: Record<string, Ctor>): void => {
  Object.assign(extra, classes);
  ctors = Object.create(null); // 新注册的类可能顶掉 three 里同名的
};

const EVENT = /^on(Pointer[A-Z]\w*|Click|DoubleClick|ContextMenu|Wheel)$/;

/** 一个属性名该怎么处理。属性名就那么几十种，算一次记下来，省掉每次的正则和切字符串 */
interface KeyInfo {
  /** children、key、ref 这类不往对象上写的 */
  reserved: boolean;
  event: boolean;
  /** 'shadow-mapSize' → ['shadow', 'mapSize']；没有短横线是 null */
  path: string[] | null;
}
const RESERVED = new Set(['children', 'key', 'ref', 'args', 'attach', 'object', 'dispose']);
const infos: Record<string, KeyInfo> = Object.create(null);
const infoOf = (key: string): KeyInfo =>
  (infos[key] ??= { reserved: RESERVED.has(key), event: EVENT.test(key), path: key.includes('-') ? key.split('-') : null });

export function createObject(type: string, props: Props): any {
  if (type === 'primitive') {
    if (!props.object) throw new Error('qi3d: <primitive> 需要 object 属性');
    return props.object;
  }
  let C = ctors[type];
  if (!C) {
    const name = type[0].toUpperCase() + type.slice(1);
    C = extra[name] ?? (THREE as unknown as Record<string, Ctor>)[name];
    if (typeof C !== 'function') {
      throw new Error(`qi3d: 未知元素 <${type}>：three 里没有 ${name}，自定义类请先 extend({ ${name} })`);
    }
    ctors[type] = C;
  }
  const args = props.args;
  if (args) return new C(...args);
  // 几何和材质写在属性里的，直接交给构造函数：不然 three 先各建一份默认的，随后就被换掉，白建的这两份占掉挂载的两成
  return GEOMETRY_FIRST.has(C) ? new C(props.geometry ?? undefined, props.material ?? undefined) : new C();
}

/** 构造函数是 (geometry, material) 的那几个类。只认 three 自己的：extend 进来的同名类参数未必是这两个 */
const GEOMETRY_FIRST = new Set<Ctor>([THREE.Mesh, THREE.SkinnedMesh, THREE.Line, THREE.LineSegments, THREE.LineLoop, THREE.Points]);

/** 构造参数（或 primitive 的 object）变了就得重建对象 */
export function needsRecreate(prev: Props, next: Props, type: string): boolean {
  if (type === 'primitive') return prev.object !== next.object;
  const a = prev.args, b = next.args;
  if (a === b) return false;
  if (!a || !b) return (a?.length ?? 0) !== (b?.length ?? 0);
  if (a.length !== b.length) return true;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return true;
  return false;
}

// 'shadow-mapSize' → obj.shadow，最后一段留给调用方
function resolve(obj: any, path: string[]): any {
  let target = obj;
  for (let i = 0; i < path.length - 1; i++) target = target?.[path[i]];
  return target;
}

// 向量、欧拉角、颜色、矩阵这类"可 set 可 copy"的数学对象原地改，不替换引用
const isMath = (v: any): boolean => typeof v === 'object' && v !== null && typeof v.set === 'function' && typeof v.copy === 'function';

function write(target: any, k: string, value: any): void {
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

function setBy(obj: any, key: string, info: KeyInfo, value: any): void {
  if (info.path === null) return write(obj, key, value);
  const target = resolve(obj, info.path);
  if (target != null) write(target, info.path[info.path.length - 1], value);
}

export const setProp = (obj: any, key: string, value: any): void => setBy(obj, key, infoOf(key), value);

// prop 被拿掉时回到默认值：用同样的 args 造一个原始对象来查
function resetProp(inst: Inst, key: string, info: KeyInfo): void {
  if (inst.type === 'primitive') return;
  try {
    inst.pristine ??= new inst.obj.constructor(...(inst.props.args ?? []));
  } catch {
    return;
  }
  const t = info.path === null ? inst.pristine : resolve(inst.pristine, info.path);
  if (t != null) setBy(inst.obj, key, info, t[info.path === null ? key : info.path[info.path.length - 1]]);
}

function setHandler(inst: Inst, name: string, fn: unknown): void {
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
export const sameValue = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
};

export function applyProps(inst: Inst, prev: Props, next: Props): void {
  const obj = inst.obj;
  let changed = false;
  for (const k in next) {
    const v = next[k];
    if (sameValue(v, prev[k])) continue; // 先比值：大多数属性两次渲染之间没变，连它是哪一类都不用查
    const info = infoOf(k);
    if (info.reserved) continue;
    changed = true;
    if (info.event) setHandler(inst, k, v);
    else if (v === undefined) { if (prev !== EMPTY) resetProp(inst, k, info); }
    else setBy(obj, k, info, v);
  }
  if (prev !== EMPTY) {
    for (const k in prev) {
      if (k in next) continue;
      const info = infoOf(k);
      if (info.reserved) continue;
      changed = true;
      if (info.event) setHandler(inst, k, undefined);
      else resetProp(inst, k, info);
    }
  }
  if (changed) {
    if (obj.isCamera) obj.updateProjectionMatrix?.();
    inst.root.invalidate();
  }
}

/** 有孩子等着清出去的父对象，和那些已经摘下、还没清出去的孩子 */
const sweeping = new Set<THREE.Object3D>();
const loose = new Set<THREE.Object3D>();

/**
 * 把摘掉的孩子从各自父对象的 children 里一趟清出去。协调器在每轮渲染结束、跑副作用之前调它。
 * three 的 remove() 每摘一个都要在 children 里找一遍再挪一遍，一次卸 N 个兄弟就是 N² 的活；这里记下、最后一趟清，是 N。
 */
export function sweep(): void {
  if (!sweeping.size) return;
  for (const parent of sweeping) {
    const kids = parent.children;
    let w = 0;
    for (let r = 0; r < kids.length; r++) {
      const c = kids[r];
      if (c.parent === parent) kids[w++] = c;
    }
    kids.length = w;
  }
  sweeping.clear();
  loose.clear();
}

/** 把对象接到宿主父级上，并记下怎么拆 */
export function attach(inst: Inst): void {
  const { obj, hostParent: parent } = inst;
  let a = inst.props.attach;
  if (a === undefined) {
    a = obj.isBufferGeometry ? 'geometry' : obj.isMaterial ? 'material' : obj.isFog || obj.isFogExp2 ? 'fog' : null;
  }
  inst.detach = null;
  inst.attached = true;
  if (typeof a === 'function') {
    const undo = a(parent, obj);
    inst.detach = typeof undo === 'function' ? undo : NOOP;
  } else if (a) {
    const info = infoOf(a);
    const target = info.path === null ? parent : resolve(parent, info.path);
    const k: string = info.path === null ? a : info.path[info.path.length - 1];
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
    if (loose.size && loose.has(obj)) sweep(); // 同一个对象刚摘下又接回来（两个 <primitive> 互换）：旧的那一条得先清掉，不然 children 里有两条
    parent.add(obj);
  } else {
    inst.detach = NOOP; // 接不上的（比如没写 attach 的辅助对象）：拆的时候也没事可做
  }
  inst.root.invalidate();
}

const NOOP = (): void => {};
const REMOVED = { type: 'removed' } as const;

/** 一般的拆法：从父对象上摘下来。只打记号，等这批卸载完由 sweep() 一趟清（见上） */
export function detach(inst: Inst): void {
  const obj = inst.obj, parent = inst.hostParent;
  if (obj.parent !== parent) return;
  obj.parent = null;
  sweeping.add(parent);
  loose.add(obj);
  obj.dispatchEvent(REMOVED);
  parent.dispatchEvent({ type: 'childremoved', child: obj });
}

/** owned：对象还归这个实例管（没被另一个 <primitive> 接手），才把它从可拾取名单里拿掉 */
export function disposeObject(inst: Inst, owned: boolean): void {
  const obj = inst.obj;
  if (owned && inst.handlers) inst.root.interactive.delete(obj);
  if (inst.type !== 'primitive' && inst.props.dispose !== null && typeof obj.dispose === 'function') obj.dispose();
}
