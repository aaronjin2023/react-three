// 一行一个形体：<Box color="tomato" position={[0, 0.5, 0]} />
// 材质属性（color、roughness…）和网格属性（position、onClick…）混着写，这里负责分开。
import type * as THREE from 'three';
import { h, isElement } from '../element.ts';
import type { NodeProps } from '../elements.ts';
import type { Component, Props, QiElement } from '../types.ts';

type MeshProps = Omit<NodeProps<typeof THREE.Mesh>, 'args' | 'material'>;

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
type GeometryArgs<K extends keyof typeof THREE> = (typeof THREE)[K] extends new (...args: infer A) => any ? A : never;

const MATERIAL = new Set([
  'color', 'roughness', 'metalness', 'opacity', 'transparent', 'wireframe', 'emissive', 'emissiveIntensity',
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'flatShading', 'side', 'envMapIntensity', 'depthWrite',
]);

function shape<Args extends any[]>(geometry: string, defaults: Args, name: string): Component<ShapeProps<Args>> {
  function Shape({ args = defaults, material, children, ...rest }: Props) {
    const mesh: Props = { castShadow: true, receiveShadow: true };
    const mat: Props = {};
    for (const k in rest) (MATERIAL.has(k) ? mat : mesh)[k] = rest[k];
    if (material && !isElement(material)) mesh.material = material; // 现成的 THREE.Material 实例
    return h('mesh', mesh,
      h(geometry, { args }),
      isElement(material) ? material : material ? null : h('meshStandardMaterial', mat),
      children);
  }
  Shape.displayName = name;
  return Shape as Component<ShapeProps<Args>>;
}

export const Box = shape<GeometryArgs<'BoxGeometry'>>('boxGeometry', [1, 1, 1], 'Box');
export const Sphere = shape<GeometryArgs<'SphereGeometry'>>('sphereGeometry', [0.5, 48, 24], 'Sphere');
export const Plane = shape<GeometryArgs<'PlaneGeometry'>>('planeGeometry', [1, 1], 'Plane');
export const Circle = shape<GeometryArgs<'CircleGeometry'>>('circleGeometry', [0.5, 64], 'Circle');
export const Ring = shape<GeometryArgs<'RingGeometry'>>('ringGeometry', [0.3, 0.5, 64], 'Ring');
export const Cylinder = shape<GeometryArgs<'CylinderGeometry'>>('cylinderGeometry', [0.5, 0.5, 1, 48], 'Cylinder');
export const Cone = shape<GeometryArgs<'ConeGeometry'>>('coneGeometry', [0.5, 1, 48], 'Cone');
export const Capsule = shape<GeometryArgs<'CapsuleGeometry'>>('capsuleGeometry', [0.3, 0.6, 8, 24], 'Capsule');
export const Torus = shape<GeometryArgs<'TorusGeometry'>>('torusGeometry', [0.5, 0.18, 24, 64], 'Torus');
export const TorusKnot = shape<GeometryArgs<'TorusKnotGeometry'>>('torusKnotGeometry', [0.4, 0.14, 128, 16], 'TorusKnot');
export const Icosahedron = shape<GeometryArgs<'IcosahedronGeometry'>>('icosahedronGeometry', [0.5, 0], 'Icosahedron');
