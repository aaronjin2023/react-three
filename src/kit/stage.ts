// 场景底子：灯光、地面、背景、环境反射、相机、相机控制。
import * as THREE from 'three';
import { OrbitControls as OrbitControlsImpl } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Fragment, h } from '../element.ts';
import { sameValue, setProp } from '../host.ts';
import { useEffect, useRef } from '../hooks.ts';
import { useFrame, useThree } from '../three-hooks.ts';
import type { Props, QiElement, QiNode, RefProp } from '../types.ts';

type Vec3 = [number, number, number];

const setRef = (ref: RefProp<any> | undefined, v: unknown) => {
  if (typeof ref === 'function') ref(v);
  else if (ref) ref.current = v;
};

/**
 * 一套能直接用的布光：天光 + 带阴影的主光 + 补光，可选地面、背景色、雾、环境反射。
 * <Studio background="#11151c" ground="#1b212b" fog={[12, 40]}>…场景…</Studio>
 * ground：颜色、false（不要地面）或 'shadow'（透明、只显示阴影）。
 */
export function Studio({
  children, background, ground = '#d9dde3', fog, intensity = 1, shadows = true, size = 20,
  environment = true, sun = [6, 10, 4],
}: {
  children?: QiNode;
  background?: THREE.ColorRepresentation;
  /** 地面颜色；false 不要地面；'shadow' 透明、只显示阴影 */
  ground?: THREE.ColorRepresentation | boolean | 'shadow';
  /** true 用默认远近，或 [near, far] */
  fog?: boolean | [number, number];
  intensity?: number;
  shadows?: boolean;
  /** 场景大致的尺寸，决定阴影覆盖范围和地面大小 */
  size?: number;
  environment?: boolean;
  /** 主光的位置 */
  sun?: Vec3;
}): QiElement {
  const { gl, scene } = useThree();

  useEffect(() => {
    if (!shadows || !gl?.shadowMap || gl.shadowMap.enabled) return;
    gl.shadowMap.enabled = true;
    scene.traverse((o: any) => { if (o.material) o.material.needsUpdate = true; }); // 已编译的材质要带上阴影
  }, [gl, shadows]);

  useEffect(() => {
    if (background == null) return;
    const prev = scene.background;
    scene.background = new THREE.Color(background);
    return () => { scene.background = prev; };
  }, [scene, background]);

  useEffect(() => {
    if (!fog) return;
    const prev = scene.fog;
    const [near, far] = Array.isArray(fog) ? fog : [size * 0.6, size * 2.2];
    scene.fog = new THREE.Fog(background ?? '#ffffff', near, far);
    return () => { scene.fog = prev; };
  }, [scene, background, fog && String(fog), size]);

  const half = size / 2;
  return h(Fragment, null,
    h('hemisphereLight', { args: ['#ffffff', '#6b7280', 0.55 * intensity] }),
    h('directionalLight', {
      position: sun, intensity: 1.9 * intensity, castShadow: shadows,
      'shadow-mapSize': [2048, 2048], 'shadow-bias': -0.0002, 'shadow-normalBias': 0.03,
      'shadow-camera-left': -half, 'shadow-camera-right': half, 'shadow-camera-top': half,
      'shadow-camera-bottom': -half, 'shadow-camera-far': size * 3,
    }),
    h('directionalLight', { position: [-sun[0], sun[1] * 0.4, -sun[2]], intensity: 0.3 * intensity }),
    environment && h(Environment, { intensity: 0.4 * intensity }),
    ground && h('mesh', { 'rotation-x': -Math.PI / 2, receiveShadow: true },
      h('circleGeometry', { args: [size * 2, 64] }),
      ground === 'shadow'
        ? h('shadowMaterial', { opacity: 0.22 }) // 只接阴影的透明地面：场景可以直接浮在网页背景上
        : h('meshStandardMaterial', { color: ground === true ? '#d9dde3' : ground, roughness: 1 })),
    children);
}

/** 不需要任何贴图文件的环境反射（three 自带的房间环境），让金属和光滑材质有东西可映 */
export function Environment({ intensity = 1, background = false }: { intensity?: number; background?: boolean }): null {
  const { gl, scene } = useThree();
  useEffect(() => {
    if (!(gl as any)?.isWebGLRenderer) return;
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = new RoomEnvironment();
    const texture = pmrem.fromScene(env, 0.04).texture;
    const prev = [scene.environment, scene.background] as const;
    scene.environment = texture;
    if (background) scene.background = texture;
    return () => {
      scene.environment = prev[0];
      if (background) scene.background = prev[1];
      texture.dispose();
      pmrem.dispose();
      env.dispose?.();
    };
  }, [gl, scene, background]);
  useEffect(() => { scene.environmentIntensity = intensity; }, [scene, intensity]);
  return null;
}

/** 声明式相机。默认接管成渲染相机；lookAt 给一个看向的点 */
export type CameraProps = Record<string, any> & {
  makeDefault?: boolean; orthographic?: boolean; lookAt?: Vec3; position?: Vec3 | THREE.Vector3; fov?: number; zoom?: number;
  ref?: RefProp<THREE.Camera>; children?: QiNode;
};
export function Camera({ makeDefault = true, orthographic = false, lookAt, children, ref, ...props }: CameraProps): QiElement {
  const state = useThree();
  const cam = useRef<any>();
  useEffect(() => {
    setRef(ref, cam.current);
    if (!makeDefault) return;
    const prev = state.camera;
    state.set({ camera: cam.current });
    return () => state.set({ camera: prev });
  }, [makeDefault, orthographic]);
  // 只在机位或看向的点变了时才对准，别在每次重渲染时把相机控制转出来的视角拉回去
  useEffect(() => {
    if (lookAt) cam.current.lookAt(...lookAt);
  }, [String(lookAt), String(props.position)]);
  return h(orthographic ? 'orthographicCamera' : 'perspectiveCamera', { ...props, ref: cam }, children);
}

/** 鼠标/触摸环绕相机。其余属性原样落到 three 的 OrbitControls 上（target、maxPolarAngle、autoRotate…） */
export type OrbitControlsProps = Partial<Omit<OrbitControlsImpl, 'target'>> & {
  target?: Vec3 | THREE.Vector3; ref?: RefProp<OrbitControlsImpl>; onChange?(controls: OrbitControlsImpl): void;
};
export function OrbitControls({ ref, onChange, ...props }: OrbitControlsProps): null {
  const { camera, canvas, invalidate } = useThree();
  const controls = useRef<OrbitControlsImpl | null>(null);
  const latest = useRef(onChange);
  latest.current = onChange;
  const applied = useRef<Props>({});

  useEffect(() => {
    if (!canvas) return;
    const c = new OrbitControlsImpl(camera, canvas);
    c.enableDamping = true;
    const changed = () => {
      invalidate();
      latest.current?.(c);
    };
    c.addEventListener('change', changed);
    controls.current = c;
    applied.current = {};
    setRef(ref, c);
    return () => {
      c.removeEventListener('change', changed);
      c.dispose();
      controls.current = null;
      setRef(ref, null);
    };
  }, [camera, canvas]);

  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    // 只写变了的属性：target 这类值用户转动之后不该被原样写回去
    for (const k in props) if (!sameValue((props as Props)[k], applied.current[k])) setProp(c, k, (props as Props)[k]);
    applied.current = props;
    invalidate();
  });

  useFrame(() => controls.current?.update());
  return null;
}
