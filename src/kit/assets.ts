// 外部资源：模型和贴图。没加载完会挂起，外面包一层 <Suspense fallback={…}>。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { h } from '../element.ts';
import type { NodeProps } from '../elements.ts';
import { useEffect, useMemo } from '../hooks.ts';
import { useFrame, useLoader } from '../three-hooks.ts';
import type { QiElement } from '../types.ts';

export const useGLTF = Object.assign((url: string): GLTF => useLoader(GLTFLoader, url), {
  preload: (url: string): void => useLoader.preload(GLTFLoader, url),
});

/** 颜色贴图默认按 sRGB 读；法线、粗糙度这类数据贴图传 { data: true } */
export function useTexture(url: string, options?: { data?: boolean }): THREE.Texture;
export function useTexture(url: string[], options?: { data?: boolean }): THREE.Texture[];
export function useTexture(url: string | string[], { data = false }: { data?: boolean } = {}): THREE.Texture | THREE.Texture[] {
  const tex = useLoader(THREE.TextureLoader, url as string[]) as THREE.Texture | THREE.Texture[];
  for (const t of Array.isArray(tex) ? tex : [tex]) {
    const space = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    if (t.colorSpace !== space) {
      t.colorSpace = space;
      t.needsUpdate = true;
    }
  }
  return tex;
}

/**
 * <Model src="robot.glb" animation="Walk" scale={2} />
 * 每个 <Model> 是独立的克隆（共用几何和材质），同一个文件可以摆很多份。
 * animation：动画片段名，或 true 表示第一段；换名字时自动交叉淡入淡出。
 */
export type ModelProps = Omit<NodeProps<typeof THREE.Group>, 'args'> & {
  src: string;
  /** 动画片段名，或 true 表示第一段 */
  animation?: string | boolean;
  shadows?: boolean;
};
export function Model({ src, animation, shadows = true, children, ...props }: ModelProps): QiElement {
  const gltf = useGLTF(src);
  const object = useMemo(() => {
    const o = cloneSkinned(gltf.scene);
    if (shadows) o.traverse((m: any) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
    return o;
  }, [gltf, shadows]);
  const mixer = useMemo(() => new THREE.AnimationMixer(object), [object]);

  // 几何和材质是和缓存共用的，不能动；但克隆出来的骨架（骨骼贴图）是这一份独有的，要自己收
  useEffect(() => () => {
    mixer.stopAllAction();
    mixer.uncacheRoot(object);
    object.traverse((o: any) => o.skeleton?.dispose());
  }, [object, mixer]);

  useEffect(() => {
    const clip = animation === true ? gltf.animations[0] : gltf.animations.find((c) => c.name === animation);
    if (!clip) {
      if (animation && animation !== true) {
        console.warn(`qi3d: ${src} 里没有叫 "${animation}" 的动画，可用的有：${gltf.animations.map((c) => c.name).join(', ') || '（无）'}`);
      }
      return;
    }
    const action = mixer.clipAction(clip);
    action.reset().fadeIn(0.25).play();
    return () => action.fadeOut(0.25);
  }, [mixer, animation]);

  useFrame((state, dt) => {
    if (!animation) return;
    mixer.update(dt);
    state.invalidate();
  });

  return h('primitive', { object, ...props }, children);
}
