// 拖木块：一个 hook，管"按住之后跟着指针走、松手时落在哪"。
import * as THREE from 'three';
import { useEffect, useRef, useState, useThree } from 'qi3d';
import { useCursor } from 'qi3d/kit';
import { TRAY, TRAY_Z, clamp, dropAt, zoneX } from './layout.ts';
import type { Drag, Press } from './layout.ts';
import type { Project, Task } from './model.ts';

/**
 * 拖动。按下由木块自己的 onPointerDown 报上来；之后的移动和松手挂在 window 上、自己拿射线去打一个水平面——
 * 不走场景的悬停事件，是因为指针一快就会滑出木块，而且别的木块会把移动事件挡掉。
 * 返回现在拖到哪了（没在拖是 null）；松手、取消的时候叫 end(按的是谁, 落在哪 | null, 是不是取消)。
 */
export function useDragging(press: Press | null, tasks: Task[], filter: Project | null, end: (id: string, drop: Drag | null, cancelled: boolean) => void) {
  const { camera, canvas } = useThree();
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef({ drag, tasks, filter, end }); // 事件回调里要看到最新的
  live.current = { drag, tasks, filter, end };
  useCursor(!!drag, 'grabbing');
  useEffect(() => {
    if (!press || !canvas) return;
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), at = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -press.planeY);
    const finish = (cancelled: boolean) => {
      const { drag, end } = live.current;
      live.current.drag = null;
      setDrag(null);
      end(press.id, drag, cancelled);
    };
    const onMove = (e: PointerEvent) => {
      if (!live.current.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return; // 手抖不算拖
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (!ray.ray.intersectPlane(plane, at)) return;
      const x = clamp(at.x + press.dx, zoneX(0) - TRAY[0], zoneX(2) + TRAY[0]);
      const z = clamp(at.z + press.dz, TRAY_Z - TRAY[1], TRAY_Z + TRAY[1]);
      const next = { id: press.id, x, z, ...dropAt(live.current.tasks, live.current.filter, x, z, press.id) };
      live.current.drag = next; // 重画之前接着来的事件也要看到
      setDrag(next);
    };
    const onUp = () => finish(false);
    const onCancel = () => finish(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(true); }; // 拖到一半按 Esc：放回原处
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey);
    };
  }, [press, camera, canvas]);
  return drag;
}
