// 一个会转的方块：悬停变色，点一下放大。两样状态都是它自己的，放几个就有几份。
import { useFrame, useRef, useState } from 'qi3d';
import type { NodeProps } from 'qi3d';
import type { Mesh } from 'three';

export function SpinningBox(props: NodeProps<typeof Mesh>) {
  const ref = useRef<Mesh>(null!);
  const [hovered, setHovered] = useState(false);
  const [big, setBig] = useState(false);

  useFrame((_, dt) => {
    ref.current.rotation.x += dt * 0.6;
    ref.current.rotation.y += dt;
  });

  return (
    <mesh
      {...props}
      ref={ref}
      scale={big ? 1.5 : 1}
      onClick={() => setBig(!big)}
      onPointerOver={() => setHovered(true)}
      onPointerOut={() => setHovered(false)}
    >
      <boxGeometry />
      <meshStandardMaterial color={hovered ? '#e5482d' : '#2f5bea'} roughness={0.35} />
    </mesh>
  );
}

/** 两盏灯，两个方块。没有用 kit，全是 three 自己的类 */
export function Scene() {
  return (
    <>
      <ambientLight intensity={0.7} />
      <directionalLight position={[3, 4, 5]} intensity={2.6} />
      <SpinningBox position={[-1.3, 0, 0]} />
      <SpinningBox position={[1.3, 0, 0]} />
    </>
  );
}
