// 最小的例子：组件、状态、事件、每帧回调。没有用 kit，全是 three 自己的类。
import { createRoot, useFrame, useRef, useState } from 'qi3d';

function SpinningBox(props) {
  const ref = useRef();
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

createRoot(document.getElementById('stage')).render(
  <>
    <ambientLight intensity={0.7} />
    <directionalLight position={[3, 4, 5]} intensity={2.6} />
    <SpinningBox position={[-1.3, 0, 0]} />
    <SpinningBox position={[1.3, 0, 0]} />
  </>,
);
