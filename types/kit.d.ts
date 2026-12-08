import type * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three/addons/controls/OrbitControls.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { Component, EventHandlers, NodeProps, QiElement, QiNode, RefProp } from './index';

type Vec3 = [number, number, number];
type MeshProps = Omit<NodeProps<typeof THREE.Mesh>, 'args' | 'material'>;
type GroupProps = NodeProps<typeof THREE.Group>;

/** 形体：材质属性和网格属性可以混着写 */
export type ShapeProps<Args extends any[]> = MeshProps & {
  args?: Args;
  /** 自定义材质：一个元素，或现成的 THREE.Material */
  material?: QiElement | THREE.Material;
  color?: THREE.ColorRepresentation;
  roughness?: number; metalness?: number; opacity?: number; transparent?: boolean; wireframe?: boolean;
  emissive?: THREE.ColorRepresentation; emissiveIntensity?: number; flatShading?: boolean; side?: THREE.Side;
  map?: THREE.Texture | null; normalMap?: THREE.Texture | null; roughnessMap?: THREE.Texture | null; metalnessMap?: THREE.Texture | null;
  envMapIntensity?: number; depthWrite?: boolean;
};
export const Box: Component<ShapeProps<ConstructorParameters<typeof THREE.BoxGeometry>>>;
export const Sphere: Component<ShapeProps<ConstructorParameters<typeof THREE.SphereGeometry>>>;
export const Plane: Component<ShapeProps<ConstructorParameters<typeof THREE.PlaneGeometry>>>;
export const Circle: Component<ShapeProps<ConstructorParameters<typeof THREE.CircleGeometry>>>;
export const Ring: Component<ShapeProps<ConstructorParameters<typeof THREE.RingGeometry>>>;
export const Cylinder: Component<ShapeProps<ConstructorParameters<typeof THREE.CylinderGeometry>>>;
export const Cone: Component<ShapeProps<ConstructorParameters<typeof THREE.ConeGeometry>>>;
export const Capsule: Component<ShapeProps<ConstructorParameters<typeof THREE.CapsuleGeometry>>>;
export const Torus: Component<ShapeProps<ConstructorParameters<typeof THREE.TorusGeometry>>>;
export const TorusKnot: Component<ShapeProps<ConstructorParameters<typeof THREE.TorusKnotGeometry>>>;
export const Icosahedron: Component<ShapeProps<ConstructorParameters<typeof THREE.IcosahedronGeometry>>>;

export const Studio: Component<{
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
}>;
export const Environment: Component<{ intensity?: number; background?: boolean }>;
export const Camera: Component<Record<string, any> & {
  makeDefault?: boolean; orthographic?: boolean; lookAt?: Vec3; position?: Vec3 | THREE.Vector3; fov?: number; zoom?: number;
  ref?: RefProp<THREE.Camera>; children?: QiNode;
}>;
export const OrbitControls: Component<Partial<Omit<OrbitControlsImpl, 'target'>> & {
  target?: Vec3 | THREE.Vector3; ref?: RefProp<OrbitControlsImpl>; onChange?(controls: OrbitControlsImpl): void;
}>;

export const useGLTF: { (url: string): GLTF; preload(url: string): void };
export function useTexture(url: string, options?: { data?: boolean }): THREE.Texture;
export function useTexture(url: string[], options?: { data?: boolean }): THREE.Texture[];
export const Model: Component<Omit<GroupProps, 'args'> & {
  src: string;
  /** 动画片段名，或 true 表示第一段 */
  animation?: string | boolean;
  shadows?: boolean;
}>;

export const Float: Component<GroupProps & { speed?: number; amplitude?: number; tilt?: number }>;
export const Spin: Component<GroupProps & { speed?: number | Vec3 }>;
export const Motion: Component<Omit<GroupProps, 'position' | 'rotation' | 'scale'> & {
  position?: Vec3; rotation?: Vec3; scale?: number | Vec3;
  /** 越大越快，默认 8 */
  stiffness?: number;
  initial?: { position?: Vec3; rotation?: Vec3; scale?: number | Vec3 };
}>;

export const Label: Component<Omit<NodeProps<typeof THREE.Sprite>, 'args'> & {
  text: string | number;
  /** 世界单位的字高 */
  size?: number;
  color?: string; background?: string; font?: string; padding?: number; radius?: number;
  /** 默认 true：永远面向相机 */
  billboard?: boolean;
}>;
export const Html: Component<Omit<GroupProps, 'args' | 'children'> & {
  /** 内容三选一：children 写页面组件（由 qi3d/dom 渲染进浮层），text 给纯文字，element 给现成的节点 */
  children?: QiNode; text?: string; element?: HTMLElement; className?: string; style?: Partial<CSSStyleDeclaration>;
  center?: boolean; interactive?: boolean;
}>;
export interface InstanceItem { position?: Vec3; rotation?: Vec3; scale?: number | Vec3; color?: THREE.ColorRepresentation }
export const Instances: Component<Omit<NodeProps<typeof THREE.InstancedMesh>, 'args'> & {
  items: InstanceItem[];
  /** 容量上限；不给就按 items 数量自动取 2 的幂 */
  limit?: number;
}>;

export function useKeyboard(): Set<string>;
export function useHover(): [boolean, Pick<EventHandlers, 'onPointerOver' | 'onPointerOut'>];
export function useCursor(active: boolean, cursor?: string): void;
