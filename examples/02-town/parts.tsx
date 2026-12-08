// 小镇的零件，用 kit 的现成形体拼的。每个只管一件事、只认属性；要记的状态（比如指针是不是停在房子上）自己记。
import { useFrame, useMemo, useRef } from 'qi3d';
import { Box, Cone, Cylinder, Float, Instances, Motion, Ring, Sphere, Spin, useCursor, useHover } from 'qi3d/kit';
import type { NodeProps, QiNode } from 'qi3d';
import type { InstanceItem } from 'qi3d/kit';
import type { Group } from 'three';

type Vec3 = [number, number, number];

// 固定种子的随机数：同一个种子每次都是同一片树林、同一片星空
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

export type Place = { id: string; name: string; note: string; at: [x: number, z: number]; turn: number; size: Vec3; wall: string; roof: string };
export type HouseProps = Omit<Place, 'id' | 'name' | 'note'> & {
  /** 夜里：窗户亮，门口多一盏灯 */
  lit?: boolean;
  /** 抬起来（选中了）。指针停在上面时它自己也会抬 */
  raised?: boolean;
  onPress?(): void;
  /** 挂在屋顶上方的东西，比如名牌 */
  children?: QiNode;
};

/** 一间房子 */
export function House({ at, turn, size, wall, roof, lit = false, raised = false, onPress, children }: HouseProps) {
  const [hovered, hover] = useHover();
  useCursor(hovered);
  const [w, hgt, d] = size;

  return (
    <Motion position={[at[0], hovered || raised ? 0.22 : 0, at[1]]} rotation={[0, turn, 0]} stiffness={12}>
      <group
        {...hover}
        onClick={(e) => {
          e.stopPropagation();
          onPress?.();
        }}
      >
        <Box args={size} position={[0, hgt / 2, 0]} color={wall} />
        <Cone args={[Math.max(w, d) * 0.82, 0.7, 4]} position={[0, hgt + 0.35, 0]} rotation-y={Math.PI / 4} color={roof} />
        <Box args={[0.26, 0.48, 0.03]} position={[-w * 0.22, 0.24, d / 2]} color="#6b4630" />
        <Box
          args={[0.3, 0.3, 0.03]}
          position={[w * 0.22, hgt * 0.58, d / 2]}
          color="#fff3c4"
          emissive="#ffc94a"
          emissiveIntensity={lit ? 3 : 0}
        />
      </group>
      {lit && <pointLight position={[w * 0.22, hgt * 0.58, d / 2 + 0.5]} color="#ffb347" intensity={2.5} distance={3.5} />}
      <group position={[0, hgt + 1.35, 0]}>{children}</group>
    </Motion>
  );
}

export type ForestProps = { count?: number; near?: number; far?: number; seed?: number; clearings?: { x: number; z: number; radius: number }[] };

/** 一圈树：两次实例化绘制，树干一次、树冠一次。clearings 里的地方不种 */
export function Forest({ count = 150, near = 5, far = 13, seed = 7, clearings = [] }: ForestProps) {
  const { trunks, crowns } = useMemo(() => {
    const rand = seeded(seed);
    const greens = ['#4f8a4b', '#5f9d55', '#3f7a48', '#6aa85c', '#7bb369'];
    const trunks: InstanceItem[] = [], crowns: InstanceItem[] = [];
    // shortcut: 空地把整圈都占了会一直试下去；试够 count 的 50 倍就停，种多少算多少
    for (let tries = 0; crowns.length < count && tries < count * 50; tries++) {
      const r = near + rand() * (far - near), a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (clearings.some((c) => Math.hypot(x - c.x, z - c.z) < c.radius)) continue;
      const s = 0.55 + rand() * 0.6;
      trunks.push({ position: [x, 0.25 * s, z], scale: s });
      crowns.push({ position: [x, (0.5 + 0.6) * s, z], scale: s, rotation: [0, rand() * 3, 0], color: greens[Math.floor(rand() * greens.length)] });
    }
    return { trunks, crowns };
  }, [count, near, far, seed, clearings]);

  return (
    <>
      <Instances items={trunks}>
        <cylinderGeometry args={[0.07, 0.1, 0.5, 6]} />
        <meshStandardMaterial color="#7a5234" roughness={1} />
      </Instances>
      <Instances items={crowns}>
        <coneGeometry args={[0.45, 1.2, 7]} />
        <meshStandardMaterial roughness={0.9} />
      </Instances>
    </>
  );
}

/** 风车：叶片一直转 */
export function Windmill(props: NodeProps<typeof Group>) {
  return (
    <group {...props}>
      <Cylinder args={[0.32, 0.55, 2.4, 8]} position={[0, 1.2, 0]} color="#efe9dc" />
      <Cone args={[0.45, 0.5, 8]} position={[0, 2.65, 0]} color="#b5482f" />
      <Spin speed={[0, 0, 1.4]} position={[0, 2.25, 0.5]}>
        {[0, 1, 2, 3].map((i) => (
          <group key={i} rotation-z={(i * Math.PI) / 2}>
            <Box args={[0.22, 1.5, 0.04]} position={[0, 0.8, 0]} color="#fbf8f0" />
          </group>
        ))}
        <Sphere args={[0.1, 16, 8]} color="#6b4630" />
      </Spin>
    </group>
  );
}

export type CarProps = { radius?: number; speed?: number; color?: string; phase?: number; lights?: boolean };

/** 绕着原点转圈的小车；lights 为真时车灯大亮 */
export function Car({ radius = 3.6, speed = 0.5, color = '#e5482d', phase = 0, lights = false }: CarProps) {
  const ref = useRef<Group>(null!);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * speed + phase;
    ref.current.position.set(Math.cos(t) * radius, 0, -Math.sin(t) * radius);
    ref.current.rotation.y = t;
  });
  return (
    <group ref={ref}>
      <Box args={[0.34, 0.2, 0.7]} position={[0, 0.2, 0]} color={color} />
      <Box args={[0.3, 0.16, 0.36]} position={[0, 0.37, -0.02]} color="#f6f3ec" />
      <Box args={[0.3, 0.06, 0.02]} position={[0, 0.2, -0.36]} color="#fff7d6" emissive="#fff0a8" emissiveIntensity={lights ? 5 : 0.4} castShadow={false} />
    </group>
  );
}

/** 一朵慢慢浮动的云 */
export function Cloud({ position, scale = 1 }: { position: Vec3; scale?: number }) {
  const white = { color: '#ffffff', roughness: 1, castShadow: false, receiveShadow: false };
  return (
    <Float position={position} speed={0.5} amplitude={0.3} tilt={0.03}>
      <group scale={scale}>
        <Sphere args={[0.6, 16, 12]} {...white} />
        <Sphere args={[0.45, 16, 12]} position={[0.6, -0.05, 0.1]} {...white} />
        <Sphere args={[0.4, 16, 12]} position={[-0.55, -0.08, -0.05]} {...white} />
      </group>
    </Float>
  );
}

/** 一天星星，一次实例化绘制 */
export function Stars({ count = 220, seed = 3, distance = 60 }) {
  const items = useMemo(() => {
    const rand = seeded(seed);
    return Array.from({ length: count }, (): InstanceItem => {
      const a = rand() * Math.PI * 2, e = 0.15 + rand() * 1.3;
      return { position: [Math.cos(a) * Math.cos(e) * distance, Math.sin(e) * distance, Math.sin(a) * Math.cos(e) * distance], scale: 0.4 + rand() };
    });
  }, [count, seed, distance]);
  return (
    <Instances items={items} castShadow={false} receiveShadow={false}>
      <sphereGeometry args={[0.12, 6, 4]} />
      <meshBasicMaterial fog={false} toneMapped={false} />
    </Instances>
  );
}

/** 一圈环路和里面的广场 */
export function Plaza({ inner, outer, paving }: { inner: number; outer: number; paving: string }) {
  return (
    <>
      <Ring args={[inner, outer, 72]} rotation-x={-Math.PI / 2} position-y={0.012} color="#4a4f58" roughness={1} castShadow={false} />
      <Cylinder args={[inner, inner, 0.02, 72]} position-y={0.008} color={paving} castShadow={false} />
    </>
  );
}
