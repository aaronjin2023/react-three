// 指针事件：射线只打带事件处理函数的对象，沿 three 的 parent 链冒泡。
// stopPropagation() 同时挡住父级和更远处被射线穿到的对象。

import type { Intersection, Object3D } from 'three';
import type { EventType, RootOptions, RootState } from './elements.ts';
import type { RootLike } from './types.ts';

type Handlers = Record<string, ((event: any) => void) | undefined>;
interface Hovered { o: Object3D; hit: Intersection; blocks: boolean }

const HOVER = ['onPointerOver', 'onPointerEnter', 'onPointerOut', 'onPointerLeave', 'onPointerMove'];
const DOM_EVENTS: Record<string, string> = {
  click: 'onClick', dblclick: 'onDoubleClick', contextmenu: 'onContextMenu', wheel: 'onWheel',
  pointerdown: 'onPointerDown', pointerup: 'onPointerUp',
};

const handlersOf = (o: any): Handlers | undefined => o.__qi?.handlers;

// 不可见的、以及被 Suspense 暂时从场景上摘下来的对象，不该接到事件
function reachable(o: any): boolean {
  for (; o; o = o.parent) if (o.visible === false || o.__qi?.attached === false) return false;
  return true;
}

export function createEvents(root: RootLike, options: RootOptions = {}): RootState['events'] {
  const state: RootState = root.state;
  let hovered = new Map<string, Hovered>(); // 悬停键 → { o, hit, blocks: 它的 over 处理函数是否挡住了后面的对象 }
  let dom: HTMLElement | null = null;
  let down: [number, number] | null = null;

  function intersect(x: number, y: number): Intersection[] {
    state.pointer.set(x, y);
    state.raycaster.setFromCamera(state.pointer, state.camera);
    const seen = new Set<string>();
    return state.raycaster.intersectObjects([...root.interactive] as Object3D[], true).filter((hit) => {
      // 一个对象（或一个实例、一个点）只算最近的那次命中：射线穿过正反两面、压在三角形公共边上都会多报
      const id = `${hit.object.uuid}/${hit.instanceId ?? ''}/${(hit.object as any).isMesh ? '' : hit.index ?? ''}`;
      if (seen.has(id) || !reachable(hit.object)) return false;
      seen.add(id);
      return true;
    });
  }

  function makeEvent(hit: Intersection, eventObject: Object3D, nativeEvent: Event | null) {
    const ev = {
      ...hit, eventObject, nativeEvent,
      pointer: state.pointer, ray: state.raycaster.ray, camera: state.camera,
      stopped: false,
      stopPropagation: () => { ev.stopped = true; },
    };
    return ev;
  }

  function bubble(name: string, hits: Intersection[], nativeEvent: Event | null): void {
    for (const hit of hits) {
      for (let o: Object3D | null = hit.object; o; o = o.parent) {
        const fn = handlersOf(o)?.[name];
        if (!fn) continue;
        const ev = makeEvent(hit, o, nativeEvent);
        fn(ev);
        if (ev.stopped) return;
      }
    }
  }

  const hasHover = (hs: Handlers | undefined) => hs && HOVER.some((n) => hs[n]);
  // 实例化网格按"对象 + 实例"记账：在两个实例之间移动也算换了目标
  const hoverKey = (o: Object3D, hit: Intersection) => (o === hit.object && hit.instanceId != null ? `${o.id}/${hit.instanceId}` : `${o.id}`);

  function leave(entry: Hovered, nativeEvent: Event | null): void {
    const hs = handlersOf(entry.o);
    if (!hs) return;
    const ev = makeEvent(entry.hit, entry.o, nativeEvent);
    hs.onPointerOut?.(ev);
    hs.onPointerLeave?.(ev);
  }

  function move(hits: Intersection[], nativeEvent: Event | null): void {
    // 1. 这次射线碰到的所有候选（还没考虑谁挡住谁）
    const candidates = new Map<string, Hovered>();
    for (const hit of hits) {
      for (let o: Object3D | null = hit.object; o; o = o.parent) {
        if (!hasHover(handlersOf(o))) continue;
        const key = hoverKey(o, hit);
        if (!candidates.has(key)) candidates.set(key, { o, hit, blocks: false });
      }
    }
    // 2. 先送走已经不在射线上的，再迎新的：共用一份"当前悬停"状态的写法才不会被后到的 out 清空
    for (const [key, entry] of hovered) {
      if (candidates.has(key)) continue;
      hovered.delete(key);
      leave(entry, nativeEvent);
    }
    // 3. 由近到远进入，碰到挡住后面的就停
    const now = new Map<string, Hovered>();
    for (const [key, entry] of candidates) {
      const hs = handlersOf(entry.o)!;
      const ev = makeEvent(entry.hit, entry.o, nativeEvent);
      const before = hovered.get(key);
      if (before) entry.blocks = before.blocks; // 记住它当初是否挡着，不然后面的对象会反复进出
      else {
        hs.onPointerOver?.(ev);
        hs.onPointerEnter?.(ev);
        entry.blocks = ev.stopped;
      }
      now.set(key, entry);
      hs.onPointerMove?.(ev);
      if (entry.blocks || ev.stopped) break;
    }
    // 4. 还在射线上、但这次被新来的挡住了的
    for (const [key, entry] of hovered) if (!now.has(key)) leave(entry, nativeEvent);
    hovered = now;
  }

  /** 用归一化设备坐标 (-1..1) 触发一次事件。DOM 监听走它，测试也可以直接调 */
  function fire(type: EventType, x: number, y: number, nativeEvent: Event | null = null): void {
    if (type === 'pointerleave') return move([], nativeEvent);
    const hits = intersect(x, y);
    if (type === 'pointermove') return move(hits, nativeEvent);
    bubble(DOM_EVENTS[type], hits, nativeEvent);
    if (type === 'click' && !hits.length) {
      for (const o of [...root.interactive]) handlersOf(o)?.onPointerMissed?.(nativeEvent);
      options.onPointerMissed?.(nativeEvent);
    }
  }

  function onDom(event: Event): void {
    const e = event as MouseEvent;
    if (!dom) return;
    if (e.type === 'pointerdown') down = [e.clientX, e.clientY];
    // 拖动（比如转相机）之后松手不算点击
    if (e.type === 'click' && down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const r = dom.getBoundingClientRect();
    fire(e.type as EventType, ((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1, e);
  }

  const types = [...Object.keys(DOM_EVENTS), 'pointermove', 'pointerleave'];
  return {
    fire,
    connect(el: HTMLElement) {
      dom = el;
      // 右键不设 passive：处理函数里要能 preventDefault，拦住浏览器的菜单
      for (const t of types) el.addEventListener(t, onDom, { passive: t !== 'contextmenu' });
    },
    disconnect() {
      if (dom) for (const t of types) dom.removeEventListener(t, onDom);
      dom = null;
    },
  };
}
