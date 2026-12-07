// 三维舞台：镜头和灯、这套画风的表面材质、几样积木、GLB 小模型。
// 改写自 Game-Anything 风格包的 _shared/world3d.mjs、engines.mjs（MIT，见上一级的 README）。
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createContext, useContext, useEffect, useMemo, useThree } from 'qi3d';
import { Camera, useGLTF } from 'qi3d/kit';

/** 当前画风的 tokens（style、配色），由画廊最外层提供；<World> 照它配灯和材质 */
export const Tokens = createContext(null);

/** 卡通材质的三级明暗；不是卡通风就是 null。<World> 做好了交给里面的 Surface 和 Piece */
const Ramp = createContext(null);

function useToonRamp(toon) {
  const ramp = useMemo(() => {
    if (!toon) return null;
    const map = new THREE.DataTexture(new Uint8Array([120, 205, 255]), 3, 1, THREE.RedFormat);
    map.minFilter = map.magFilter = THREE.NearestFilter;
    map.generateMipmaps = false;
    map.needsUpdate = true;
    return map;
  }, [toon]);
  useEffect(() => () => ramp?.dispose(), [ramp]);
  return ramp;
}

/**
 * 三维舞台：正交镜头从 eye 看向 at，画面竖直方向正好装下 span 个世界单位（舞台固定是 960:560，所以只按高度定缩放）。
 * 灯默认照这套画风配一盏天光、一盏主光；画风有自己的灯就从 lights 传进来。
 */
export function World({ sky, eye, at, span, lights, children }) {
  const { palette, style } = useContext(Tokens);
  const height = useThree((state) => state.size.height);
  const toon = style === 'cel-shaded';
  const ramp = useToonRamp(toon);
  return (
    <Ramp.Provider value={ramp}>
      <color attach="background" args={[sky]} />
      <Camera orthographic position={eye} lookAt={at} zoom={height / span} near={0.05} far={160} />
      {lights ?? (
        <>
          <hemisphereLight args={['#fff4cf', palette.night, toon ? 2.2 : 2.35]} />
          <directionalLight color="#ffebcb" intensity={toon ? 2.65 : 2.15} position={[-4, 8, 5]} />
        </>
      )}
      {children}
    </Ramp.Provider>
  );
}

/** 这套画风的表面材质：卡通风是三级明暗，其余是不平滑的漫反射；flat 是不受光的纯色 */
export function Surface({ color, flat = false, ...props }) {
  const ramp = useContext(Ramp);
  if (flat) return <meshBasicMaterial color={color} {...props} />;
  return ramp
    ? <meshToonMaterial color={color} gradientMap={ramp} {...props} />
    : <meshLambertMaterial color={color} flatShading {...props} />;
}

export const Block = ({ color, at, size, flat, ...props }) => (
  <mesh position={at} {...props}><boxGeometry args={size} /><Surface color={color} flat={flat} /></mesh>
);
export const Ball = ({ color, at, r, flat, ...props }) => (
  <mesh position={at} {...props}><sphereGeometry args={[r, 18, 12]} /><Surface color={color} flat={flat} /></mesh>
);
export const Rod = ({ color, at, r, h, sides = 12, flat, ...props }) => (
  <mesh position={at} {...props}><cylinderGeometry args={[r, r, h, sides]} /><Surface color={color} flat={flat} /></mesh>
);
/** 贴在地上的纯色椭圆（脚下的影子） */
export const Disc = ({ color, at, rx, rz, ...props }) => (
  <mesh position={at} rotation-x={-Math.PI / 2} scale={[rx, rz, 1]} {...props}>
    <circleGeometry args={[1, 40]} /><meshBasicMaterial color={color} />
  </mesh>
);

/** 加载好的 GLB 克隆一份摆正：底面中心落在原点，最长边缩到 size；给了 ramp 就换成卡通材质，颜色和贴图照留 */
function useFitted(src, size, ramp) {
  const gltf = useGLTF(src);
  const fitted = useMemo(() => {
    const model = cloneSkinned(gltf.scene); // 带骨骼的模型（滑手）普通克隆会留在原地
    if (ramp) {
      model.traverse((node) => {
        if (!node.isMesh || Array.isArray(node.material)) return;
        const { color = '#ffffff', map = null } = node.material;
        node.material = new THREE.MeshToonMaterial({ color, map, gradientMap: ramp });
      });
    }
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3()), dim = bounds.getSize(new THREE.Vector3());
    model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
    const pivot = new THREE.Group();
    pivot.add(model);
    pivot.scale.setScalar(size / Math.max(dim.x, dim.y, dim.z));
    return pivot;
  }, [gltf, size, ramp]);
  // 几何和原材质是和加载缓存共用的，只收这一份自己换上的卡通材质
  useEffect(() => () => {
    if (ramp) fitted.traverse((node) => { if (node.isMesh) node.material.dispose(); });
  }, [fitted, ramp]);
  return fitted;
}

/**
 * 一件 GLB 小模型：底面中心落在原点，最长边缩到 size，材质跟着这套画风走。
 * 其余属性（position、rotation-y、scale、ref）落在外面这层组上。没加载完会挂起，要包在 <Suspense> 里。
 */
export function Piece({ src, size = 1, ...props }) {
  const fitted = useFitted(src, size, useContext(Ramp));
  return <group {...props}><primitive object={fitted} /></group>;
}
