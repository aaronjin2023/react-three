// 三维舞台：镜头和灯、这套画风的表面材质、几样积木、GLB 小模型。
// 改写自 Game-Anything 风格包的 _shared/world3d.mjs、engines.mjs（MIT，见上一级的 README）。
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { createContext, useContext, useEffect, useMemo, useThree } from 'qi3d';
import type { NodeProps, QiNode } from 'qi3d';
import { Camera, useGLTF } from 'qi3d/kit';
import type { StyleTokens } from './pack.ts';

export type Vec3 = [number, number, number];
/** 落在一个组、一个 mesh 上的属性（position、rotation-y、scale、ref、visible…） */
export type GroupProps = Omit<NodeProps<typeof THREE.Group>, 'args'>;
export type MeshProps = Omit<NodeProps<typeof THREE.Mesh>, 'args'>;

/** 当前画风的 tokens（style、配色），由画廊最外层提供；<World> 照它配灯和材质 */
export const Tokens = createContext<StyleTokens | null>(null);

function useTokens() {
  const tokens = useContext(Tokens);
  if (!tokens) throw new Error('<World> 外面要有 <Tokens.Provider>');
  return tokens;
}

/** 卡通材质的三级明暗；不是卡通风就是 null。<World> 做好了交给里面的 Surface 和 Piece */
const Ramp = createContext<THREE.DataTexture | null>(null);

function useToonRamp(toon: boolean) {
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
type WorldProps = { sky: THREE.ColorRepresentation; eye: Vec3; at: Vec3; span: number; lights?: QiNode; children?: QiNode };

export function World({ sky, eye, at, span, lights, children }: WorldProps) {
  const { palette, style } = useTokens();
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
export function Surface({ color, flat = false }: { color: THREE.ColorRepresentation; flat?: boolean }) {
  const ramp = useContext(Ramp);
  if (flat) return <meshBasicMaterial color={color} />;
  return ramp
    ? <meshToonMaterial color={color} gradientMap={ramp} />
    : <meshLambertMaterial color={color} flatShading />;
}

/** 积木共有的：颜色、摆在哪（at）、是不是不受光的纯色（flat），其余属性落在 mesh 上 */
type BrickProps = { color: THREE.ColorRepresentation; at: Vec3; flat?: boolean } & Omit<MeshProps, 'position'>;

export type BlockProps = BrickProps & { size: Vec3 };

export const Block = ({ color, at, size, flat, ...props }: BlockProps) => (
  <mesh position={at} {...props}><boxGeometry args={size} /><Surface color={color} flat={flat} /></mesh>
);
export const Ball = ({ color, at, r, flat, ...props }: BrickProps & { r: number }) => (
  <mesh position={at} {...props}><sphereGeometry args={[r, 18, 12]} /><Surface color={color} flat={flat} /></mesh>
);
export const Rod = ({ color, at, r, h, sides = 12, flat, ...props }: BrickProps & { r: number; h: number; sides?: number }) => (
  <mesh position={at} {...props}><cylinderGeometry args={[r, r, h, sides]} /><Surface color={color} flat={flat} /></mesh>
);
/** 贴在地上的纯色椭圆（脚下的影子） */
export const Disc = ({ color, at, rx, rz, ...props }: Omit<BrickProps, 'flat' | 'scale'> & { rx: number; rz: number }) => (
  <mesh position={at} rotation-x={-Math.PI / 2} scale={[rx, rz, 1]} {...props}>
    <circleGeometry args={[1, 40]} /><meshBasicMaterial color={color} />
  </mesh>
);

/** 加载好的 GLB 克隆一份摆正：底面中心落在原点，最长边缩到 size；给了 ramp 就换成卡通材质，颜色和贴图照留 */
function useFitted(src: string, size: number, ramp: THREE.DataTexture | null) {
  const gltf = useGLTF(src);
  const fitted = useMemo(() => {
    const model = cloneSkinned(gltf.scene); // 带骨骼的模型（滑手）普通克隆会留在原地
    if (ramp) {
      model.traverse((node) => {
        if (!(node instanceof THREE.Mesh) || Array.isArray(node.material)) return;
        const { color = '#ffffff', map = null }: { color?: THREE.ColorRepresentation; map?: THREE.Texture | null } = node.material;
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
    if (ramp) fitted.traverse((node) => { if (node instanceof THREE.Mesh) node.material.dispose(); });
  }, [fitted, ramp]);
  return fitted;
}

/**
 * 一件 GLB 小模型：底面中心落在原点，最长边缩到 size，材质跟着这套画风走。
 * 其余属性（position、rotation-y、scale、ref）落在外面这层组上。没加载完会挂起，要包在 <Suspense> 里。
 */
export type PieceProps = { src: string; size?: number } & GroupProps;

export function Piece({ src, size = 1, ...props }: PieceProps) {
  const fitted = useFitted(src, size, useContext(Ramp));
  return <group {...props}><primitive object={fitted} /></group>;
}
