// 机械蜻蜓用到的小组件：各管一件事，只认属性，悬停这类状态自己记。
// 它们不知道 store，也不知道蜻蜓长什么样，依赖只有 three、qi3d 和 kit，可以整个搬走用。
import * as THREE from 'three';
import { useFrame, useRef } from 'qi3d';
import type { NodeProps, QiNode } from 'qi3d';
import { Cylinder, Html, Motion, useCursor, useHover } from 'qi3d/kit';

type Vec3 = [number, number, number];
const UP = new THREE.Vector3(0, 1, 0);
const ZERO: Vec3 = [0, 0, 0];

/** 两点之间架一根杆 */
export function Strut({ from, to, radius = 0.03, tip = radius, material }: { from: Vec3; to: Vec3; radius?: number; tip?: number; material: THREE.Material }) {
  const a = new THREE.Vector3(...from), dir = new THREE.Vector3(...to).sub(a);
  const length = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
  return <Cylinder args={[tip, radius, length, 10]} position={a.addScaledVector(dir, 0.5).toArray()} quaternion={q.toArray()} material={material} />;
}

/** 左右对称的东西只写右边那份，左边镜像出来 */
export const Sides = ({ children }: { children: (side: number) => QiNode }) => [1, -1].map((side) => <group key={side} scale-x={side}>{children(side)}</group>);

// 名牌的样子写在这里，换个页面也是它；页面要改就给 tagClass
const TAG = { padding: '6px 10px', borderRadius: '1px', background: '#26211a', color: '#e4d9c0', font: '700 12px/1.3 ui-monospace, "SF Mono", Menlo, monospace', letterSpacing: '0.08em', whiteSpace: 'nowrap' };

export type PartProps = {
  name: string;
  /** 装好时的位置和朝向 */
  at?: Vec3; rot?: Vec3;
  /** 拆开时再挪多少、转多少 */
  out?: Vec3; twist?: Vec3;
  /** 现在拆到几成：0 在原位，1 完全拆开。中间的过渡它自己走 */
  t?: number;
  /** 名牌挂多高，或者挂在哪 */
  tag?: number | Vec3;
  tagClass?: string;
  onPress?(): void;
  children?: QiNode;
};

/** 爆炸图里的一个零件：只声明装好时在哪、拆开时去哪。悬停是它自己的状态：放大一点，挂出名牌 */
export function Part({ name, at = ZERO, rot = ZERO, out = ZERO, twist = ZERO, t = 0, tag = 0.45, tagClass, onPress, children }: PartProps) {
  const [hovered, hover] = useHover();
  useCursor(hovered);
  return (
    <Motion
      position={[at[0] + out[0] * t, at[1] + out[1] * t, at[2] + out[2] * t]}
      rotation={[rot[0] + twist[0] * t, rot[1] + twist[1] * t, rot[2] + twist[2] * t]}
      scale={hovered ? 1.06 : 1}
      stiffness={9}
    >
      <group {...hover} onClick={(e) => { e.stopPropagation(); onPress?.(); }}>
        {children}
      </group>
      {hovered && <Html position={Array.isArray(tag) ? tag : [0, tag, 0]} className={tagClass} style={TAG} text={name} />}
    </Motion>
  );
}

/** 一只转着的齿轮。speed 是每秒转多少弧度，负的反着转 */
export function Gear({ geometry, material, speed, ...props }: { geometry: THREE.BufferGeometry; material: THREE.Material; speed: number } & NodeProps<typeof THREE.Group>) {
  const ref = useRef<THREE.Mesh>(null!);
  useFrame((_, dt) => {
    ref.current.rotation.z += dt * speed;
  });
  return (
    <group {...props} rotation-y={Math.PI / 2}>
      <mesh ref={ref} geometry={geometry} material={material} castShadow />
    </group>
  );
}

/** 让里面的东西绕根部上下扇。power 是力度（0 不扇，1 全力）；改了不是立刻跟上，慢慢过去 */
export function Flap({ power, phase = 0, children }: { power: number; phase?: number; children?: QiNode }) {
  const ref = useRef<THREE.Group>(null!), now = useRef(0);
  useFrame(({ clock }) => {
    // 每帧都在变的量不进 state，直接改对象
    now.current += (power - now.current) * 0.08;
    ref.current.rotation.z = 0.06 + Math.sin(clock.elapsedTime * 38 + phase) * 0.34 * now.current;
  });
  return <group ref={ref}>{children}</group>;
}
