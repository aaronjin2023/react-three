// 动起来：漂浮、自转、朝目标平滑过渡。
import * as THREE from 'three';
import { h } from '../element.js';
import { useEffect, useFrame, useMemo, useRef } from '../hooks.js';

/** 让子物体轻轻漂浮 */
export function Float({ speed = 1, amplitude = 0.15, tilt = 0.15, children, ...props }) {
  const ref = useRef();
  const phase = useMemo(() => Math.random() * 100, []);
  useFrame((state) => {
    const t = state.clock.elapsedTime * speed + phase, g = ref.current;
    g.position.y = Math.sin(t) * amplitude;
    g.rotation.x = Math.cos(t * 0.7) * tilt;
    g.rotation.z = Math.sin(t * 0.5) * tilt;
    state.invalidate();
  });
  return h('group', props, h('group', { ref }, children));
}

/** 匀速自转。speed 是弧度/秒，可以给单个数（绕 y）或 [x, y, z] */
export function Spin({ speed = 1, children, ...props }) {
  const ref = useRef();
  useFrame((state, dt) => {
    const r = ref.current.rotation;
    if (Array.isArray(speed)) {
      r.x += speed[0] * dt; r.y += speed[1] * dt; r.z += speed[2] * dt;
    } else r.y += speed * dt;
    state.invalidate();
  });
  return h('group', props, h('group', { ref }, children));
}

const vec3 = (v, fallback) => (v == null ? fallback : typeof v === 'number' ? [v, v, v] : v);
const AXES = ['x', 'y', 'z'];

/**
 * 声明目标，过程自动补：<Motion position={open ? [0, 2, 0] : [0, 0, 0]} scale={hovered ? 1.2 : 1}>
 * position / rotation / scale 一变，就从当前值平滑趋近过去（指数阻尼，stiffness 越大越快）。
 * initial={{ scale: 0 }} 可以指定入场前的起点。
 */
export function Motion({ position, rotation, scale, stiffness = 8, initial, children, ...props }) {
  const ref = useRef();
  const target = useRef();
  target.current = { position: vec3(position, [0, 0, 0]), rotation: vec3(rotation, [0, 0, 0]), scale: vec3(scale, [1, 1, 1]) };

  useEffect(() => {
    const g = ref.current, t = target.current;
    g.position.fromArray(vec3(initial?.position, t.position));
    g.rotation.fromArray(vec3(initial?.rotation, t.rotation));
    g.scale.fromArray(vec3(initial?.scale, t.scale));
  }, []);

  useFrame((state, dt) => {
    const g = ref.current, t = target.current;
    let moving = false;
    for (const key of ['position', 'rotation', 'scale']) {
      for (let i = 0; i < 3; i++) {
        const a = AXES[i], cur = g[key][a], to = t[key][i];
        if (cur === to) continue;
        g[key][a] = Math.abs(to - cur) < 1e-4 ? to : THREE.MathUtils.damp(cur, to, stiffness, dt);
        moving = true;
      }
    }
    if (moving) state.invalidate();
  });

  return h('group', { ...props, ref }, children);
}
