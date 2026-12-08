// 二维舞台：坐标就是画面上的像素；一层层的图要么是画布画出来的，要么是图片。
// 改写自 Game-Anything 风格包的 _shared/engines.mjs（MIT，见上一级的 README）。
import * as THREE from 'three';
import { useEffect, useMemo, useThree } from 'qi3d';
import type { NodeProps, QiNode } from 'qi3d';
import { Camera, useTexture } from 'qi3d/kit';
import type { G } from './draw.ts';
import { H, W } from './game.ts';
import { useTick } from './time.ts';

/** 一块地方：[x, y, 宽, 高] */
export type Box = [x: number, y: number, w: number, h: number];

const FULL: Box = [0, 0, W, H];

/**
 * 二维舞台：里面的坐标就是 960×560 画面上的像素，原点在左上角、y 朝下，转角也和画布一样顺时针为正，
 * 所以照着画布的坐标摆就行。z 越大越靠前（范围 ±400）；半透明的层之间给不同的 z。
 */
export function Stage({ sky, children }: { sky?: THREE.ColorRepresentation; children?: QiNode }) {
  const height = useThree((state) => state.size.height);
  return (
    <>
      {sky && <color attach="background" args={[sky]} />}
      <Camera orthographic position={[0, 0, 500]} zoom={height / H} near={1} far={1000} />
      <group position={[-W / 2, H / 2, 0]} scale={[1, -1, 1]}>{children}</group>
    </>
  );
}

/** 贴着一张图的平面，占 box = [x, y, 宽, 高] 这块地方。其余属性（ref、visible…）落在这个 mesh 上 */
type SheetProps = { box: Box; map: THREE.Texture; z?: number; opacity?: number } & Omit<NodeProps<typeof THREE.Mesh>, 'args' | 'position'>;
/** 画出来的层和图片共用的那几样：z、opacity，加上落在 mesh 上的其余属性 */
type LayerProps = Omit<SheetProps, 'box' | 'map'>;

function Sheet({ box: [x, y, w, h], map, z = 0, opacity = 1, ...props }: SheetProps) {
  return (
    <mesh position={[x + w / 2, y + h / 2, z]} {...props}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={map} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

/** 一张对着 box 的画布和它的贴图。g 用的就是 box 所在的那套坐标；res 是每个舞台像素画几个点 */
function useCanvas([x, y, w, h]: Box, res: number, pixel: boolean) {
  const canvas = useMemo(() => {
    const element = document.createElement('canvas');
    element.width = Math.ceil(w * res);
    element.height = Math.ceil(h * res);
    const g = element.getContext('2d')!;
    g.scale(res, res);
    g.translate(-x, -y);
    g.imageSmoothingEnabled = !pixel;
    const texture = new THREE.CanvasTexture(element);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false; // 舞台的 y 朝下
    if (pixel) {
      texture.magFilter = texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
    }
    /** 擦干净重画一遍；画笔的线型、透明度不带到下一遍 */
    const paint = <A extends unknown[]>(draw: (g: G, ...args: A) => void, ...args: A) => {
      g.save();
      g.clearRect(x, y, w, h);
      draw(g, ...args);
      g.restore();
      texture.needsUpdate = true;
    };
    return { texture, paint };
  }, [x, y, w, h, res, pixel]);
  useEffect(() => () => canvas.texture.dispose(), [canvas]);
  return canvas;
}

/**
 * 画出来的一层：draw(g) 用画布 2D 接口画，贴成一张平面。box = [x, y, 宽, 高] 是它在所在组里占的范围，画的时候用同一套坐标。
 * 只画一遍；deps 里的值变了才重画。pixel 是一格一格最近邻放大（像素风）。z、opacity 和其余属性见 Sheet。
 */
export type PaintProps = { box?: Box; draw: (g: G) => void; deps?: readonly unknown[]; res?: number; pixel?: boolean } & LayerProps;

export function Paint({ box = FULL, draw, deps = [], res = 2, pixel = false, ...sheet }: PaintProps) {
  const canvas = useCanvas(box, res, pixel);
  useEffect(() => canvas.paint(draw), [canvas, ...deps]);
  return <Sheet box={box} map={canvas.texture} {...sheet} />;
}

/** 每帧重画的一层：draw(g, t, still)。只给真的在变形的那一小块用，位置的移动交给外面的组 */
export type LivePaintProps = { box?: Box; draw: (g: G, t: number, still: boolean) => void; res?: number; pixel?: boolean } & LayerProps;

export function LivePaint({ box = FULL, draw, res = 2, pixel = false, ...sheet }: LivePaintProps) {
  const canvas = useCanvas(box, res, pixel);
  useTick((t, still) => canvas.paint(draw, t, still));
  return <Sheet box={box} map={canvas.texture} {...sheet} />;
}

/** 像素格上的一层：一个单位画一个点，最近邻放大 */
export const Pixels = (props: PaintProps) => <Paint res={1} pixel {...props} />;

/** 图片文件的像素数据，给 draw 里的 g.drawImage 用。没加载完会挂起 */
export const useImage = (src: string) => useTexture(src).image as HTMLImageElement;

/** 一张图片贴成的平面，box = [x, y, 宽, 高]。没加载完会挂起，要包在 <Suspense> 里 */
export function Sprite({ src, box, pixel = false, ...sheet }: { src: string; box: Box; pixel?: boolean } & LayerProps) {
  const map = useTexture(src);
  useEffect(() => {
    map.flipY = false;
    if (pixel) {
      map.magFilter = map.minFilter = THREE.NearestFilter;
      map.generateMipmaps = false;
    }
    map.needsUpdate = true;
  }, [map, pixel]);
  return <Sheet box={box} map={map} {...sheet} />;
}
