// 小镇：用 kit 的现成零件拼一个能逛的场景。昼夜和选中的房子放在 store 里，页面上的按钮和 3D 场景共用它。
import { createRoot, createStore, useFrame, useMemo, useRef, useState } from 'qi3d';
import { Box, Cone, Cylinder, Float, Html, Instances, OrbitControls, Motion, Ring, Sphere, Spin, Studio, useCursor } from 'qi3d/kit';
import type { NodeProps } from 'qi3d';
import type { InstanceItem } from 'qi3d/kit';
import type { Group } from 'three';

type Vec3 = [number, number, number];
type Place = { id: string; name: string; note: string; at: [x: number, z: number]; turn: number; size: Vec3; wall: string; roof: string };

const useWorld = createStore<{ night: boolean; selected: string | null }>(() => ({ night: false, selected: null }));

const HOUSES: Place[] = [
  { id: 'bakery', name: '面包房', note: '清晨五点开炉', at: [-1.9, 1.1], turn: 0.5, size: [1.3, 0.9, 1.1], wall: '#f1c27d', roof: '#b5482f' },
  { id: 'post', name: '邮局', note: '信走得慢，但都会到', at: [1.6, 1.5], turn: -0.4, size: [1.5, 1.1, 1.0], wall: '#e8e2d2', roof: '#2f5bea' },
  { id: 'clinic', name: '诊所', note: '周三休息', at: [1.9, -1.2], turn: -2.2, size: [1.2, 1.3, 1.1], wall: '#f4f1ea', roof: '#3a8f7b' },
  { id: 'school', name: '小学', note: '一共二十三个学生', at: [-1.5, -1.6], turn: 2.5, size: [1.9, 0.9, 1.0], wall: '#f0d9a8', roof: '#8a4b2d' },
  { id: 'tea', name: '茶馆', note: '下雨天人最多', at: [0.1, 0.1], turn: 0, size: [1.0, 1.5, 1.0], wall: '#d9c7b0', roof: '#5b4a8a' },
];

// 固定种子的随机数，每次打开都是同一片树林
function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function House({ id, name, note, at, turn, size, wall, roof }: Place) {
  const night = useWorld((s) => s.night);
  const selected = useWorld((s) => s.selected === id);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  const [w, hgt, d] = size;

  return (
    <Motion position={[at[0], hovered || selected ? 0.22 : 0, at[1]]} rotation={[0, turn, 0]} stiffness={12}>
      <group
        onClick={(e) => {
          e.stopPropagation();
          useWorld.setState({ selected: selected ? null : id });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <Box args={size} position={[0, hgt / 2, 0]} color={wall} />
        <Cone args={[Math.max(w, d) * 0.82, 0.7, 4]} position={[0, hgt + 0.35, 0]} rotation-y={Math.PI / 4} color={roof} />
        <Box args={[0.26, 0.48, 0.03]} position={[-w * 0.22, 0.24, d / 2]} color="#6b4630" />
        <Box
          args={[0.3, 0.3, 0.03]}
          position={[w * 0.22, hgt * 0.58, d / 2]}
          color="#fff3c4"
          emissive="#ffc94a"
          emissiveIntensity={night ? 3 : 0}
        />
      </group>
      {night && <pointLight position={[w * 0.22, hgt * 0.58, d / 2 + 0.5]} color="#ffb347" intensity={2.5} distance={3.5} />}
      {selected && <Html position={[0, hgt + 1.35, 0]} className="bubble" text={`${name} · ${note}`} />}
    </Motion>
  );
}

function Forest() {
  const { trunks, crowns } = useMemo(() => {
    const rand = seeded(7);
    const greens = ['#4f8a4b', '#5f9d55', '#3f7a48', '#6aa85c', '#7bb369'];
    const trunks: InstanceItem[] = [], crowns: InstanceItem[] = [];
    while (crowns.length < 150) {
      const r = 5.2 + rand() * 8, a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x - 5.6, z + 2.4) < 1.6) continue; // 给风车留块空地
      const s = 0.55 + rand() * 0.6;
      trunks.push({ position: [x, 0.25 * s, z], scale: s });
      crowns.push({ position: [x, (0.5 + 0.6) * s, z], scale: s, rotation: [0, rand() * 3, 0], color: greens[Math.floor(rand() * greens.length)] });
    }
    return { trunks, crowns };
  }, []);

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

function Windmill(props: NodeProps<typeof Group>) {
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

function Car({ radius = 3.6, speed = 0.5, color = '#e5482d', phase = 0 }) {
  const ref = useRef<Group>(null!);
  const night = useWorld((s) => s.night);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * speed + phase;
    ref.current.position.set(Math.cos(t) * radius, 0, -Math.sin(t) * radius);
    ref.current.rotation.y = t;
  });
  return (
    <group ref={ref}>
      <Box args={[0.34, 0.2, 0.7]} position={[0, 0.2, 0]} color={color} />
      <Box args={[0.3, 0.16, 0.36]} position={[0, 0.37, -0.02]} color="#f6f3ec" />
      <Box args={[0.3, 0.06, 0.02]} position={[0, 0.2, -0.36]} color="#fff7d6" emissive="#fff0a8" emissiveIntensity={night ? 5 : 0.4} castShadow={false} />
    </group>
  );
}

function Cloud({ position, scale = 1 }: { position: Vec3; scale?: number }) {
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

function Stars() {
  const items = useMemo(() => {
    const rand = seeded(3);
    return Array.from({ length: 220 }, (): InstanceItem => {
      const a = rand() * Math.PI * 2, e = 0.15 + rand() * 1.3;
      return { position: [Math.cos(a) * Math.cos(e) * 60, Math.sin(e) * 60, Math.sin(a) * Math.cos(e) * 60], scale: 0.4 + rand() };
    });
  }, []);
  return (
    <Instances items={items} castShadow={false} receiveShadow={false}>
      <sphereGeometry args={[0.12, 6, 4]} />
      <meshBasicMaterial fog={false} toneMapped={false} />
    </Instances>
  );
}

function Town() {
  const night = useWorld((s) => s.night);
  return (
    <Studio
      background={night ? '#0e1422' : '#bfe3f2'}
      ground={night ? '#27382c' : '#8fc06a'}
      intensity={night ? 0.22 : 1}
      fog={[16, 48]}
      size={24}
      sun={night ? [-6, 9, -3] : [6, 10, 4]}
    >
      <OrbitControls target={[0, 0.6, 0]} maxPolarAngle={1.45} minDistance={6} maxDistance={26} />
      <Ring args={[3.25, 3.95, 72]} rotation-x={-Math.PI / 2} position-y={0.012} color="#4a4f58" roughness={1} castShadow={false} />
      <Cylinder args={[3.25, 3.25, 0.02, 72]} position-y={0.008} color={night ? '#5a5346' : '#e3d6b8'} castShadow={false} />
      {HOUSES.map((house) => <House key={house.id} {...house} />)}
      <Car />
      <Car color="#2f5bea" speed={0.38} phase={2.4} />
      <Windmill position={[5.6, 0, -2.4]} rotation-y={-0.7} />
      <Forest />
      {night ? <Stars /> : (
        <>
          <Cloud position={[-4, 5.2, -3]} scale={1.3} />
          <Cloud position={[3.5, 6, 1]} />
          <Cloud position={[0, 5.6, -7]} scale={1.6} />
        </>
      )}
    </Studio>
  );
}

createRoot(document.getElementById('stage')!, {
  camera: { position: [10, 9, 13.5], fov: 36 },
  onPointerMissed: () => useWorld.setState({ selected: null }),
}).render(<Town />);

// 页面上的普通 DOM 按钮：读写同一个 store
const toggle = document.getElementById('night')!;
toggle.addEventListener('click', () => useWorld.setState((s) => ({ night: !s.night })));
useWorld.subscribe(({ night }) => {
  toggle.setAttribute('aria-pressed', String(night));
  toggle.textContent = night ? '夜' : '昼';
  document.body.classList.toggle('dark', night);
});
