// 一行一个形体：<Box color="tomato" position={[0, 0.5, 0]} />
// 材质属性（color、roughness…）和网格属性（position、onClick…）混着写，这里负责分开。
import { h, isElement } from '../element.js';

const MATERIAL = new Set([
  'color', 'roughness', 'metalness', 'opacity', 'transparent', 'wireframe', 'emissive', 'emissiveIntensity',
  'map', 'normalMap', 'roughnessMap', 'metalnessMap', 'flatShading', 'side', 'envMapIntensity', 'depthWrite',
]);

function shape(geometry, defaults, name) {
  function Shape({ args = defaults, material, children, ...rest }) {
    const mesh = { castShadow: true, receiveShadow: true };
    const mat = {};
    for (const k in rest) (MATERIAL.has(k) ? mat : mesh)[k] = rest[k];
    if (material && !isElement(material)) mesh.material = material; // 现成的 THREE.Material 实例
    return h('mesh', mesh,
      h(geometry, { args }),
      isElement(material) ? material : material ? null : h('meshStandardMaterial', mat),
      children);
  }
  Shape.displayName = name;
  return Shape;
}

export const Box = shape('boxGeometry', [1, 1, 1], 'Box');
export const Sphere = shape('sphereGeometry', [0.5, 48, 24], 'Sphere');
export const Plane = shape('planeGeometry', [1, 1], 'Plane');
export const Circle = shape('circleGeometry', [0.5, 64], 'Circle');
export const Ring = shape('ringGeometry', [0.3, 0.5, 64], 'Ring');
export const Cylinder = shape('cylinderGeometry', [0.5, 0.5, 1, 48], 'Cylinder');
export const Cone = shape('coneGeometry', [0.5, 1, 48], 'Cone');
export const Capsule = shape('capsuleGeometry', [0.3, 0.6, 8, 24], 'Capsule');
export const Torus = shape('torusGeometry', [0.5, 0.18, 24, 64], 'Torus');
export const TorusKnot = shape('torusKnotGeometry', [0.4, 0.14, 128, 16], 'TorusKnot');
export const Icosahedron = shape('icosahedronGeometry', [0.5, 0], 'Icosahedron');
