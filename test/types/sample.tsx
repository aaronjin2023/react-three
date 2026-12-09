// 类型声明的自查：这个文件只做类型检查（npm run typecheck），不运行。
import * as THREE from 'three';
import {
  ErrorBoundary, Suspense, createContext, createRoot, createStore, memo, useContext, useEffect, useFrame, useRef, useState, useThree,
} from 'qi3d';
import { Box, Camera, Html, Instances, Label, Model, Motion, OrbitControls, Studio, useHover } from 'qi3d/kit';

const Theme = createContext('light');
const useGame = createStore<{ score: number; add(): void }>((set) => ({ score: 0, add: () => set((s) => ({ score: s.score + 1 })) }));

const Crate = memo(function Crate({ position, label }: { position: [number, number, number]; label?: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const [on, setOn] = useState(false);
  const theme: string = useContext(Theme);
  const score: number = useGame((s) => s.score);
  const full: boolean = useGame.is('score', 10);
  // @ts-expect-error 值的类型得跟字段对得上
  useGame.is('score', 'ten');
  // @ts-expect-error 没有这个字段
  useGame.is('level', 1);
  void full;
  const camera = useThree((s) => s.camera);
  const [hovered, bind] = useHover();
  useEffect(() => () => void camera.position.x, [camera]);
  useFrame((state, dt) => {
    if (ref.current) ref.current.rotation.y += dt * state.clock.elapsedTime;
  });
  return (
    <mesh
      ref={ref}
      position={position}
      scale={on ? 1.2 : 1}
      rotation-x={0.2}
      castShadow
      onClick={(e) => { e.stopPropagation(); setOn(!on); const p: THREE.Vector3 | undefined = e.point; void p; }}
      {...bind}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={hovered ? 'red' : theme === 'light' ? '#fff' : 0x222222} roughness={0.4} />
      {label && <Label text={`${label} ${score}`} position={[0, 1, 0]} />}
    </mesh>
  );
});

function App() {
  return (
    <Theme.Provider value="dark">
      <Studio background="#111" ground="shadow" fog={[10, 40]}>
        <Camera position={[0, 2, 6]} lookAt={[0, 0, 0]} fov={40} />
        <OrbitControls target={[0, 1, 0]} maxPolarAngle={1.4} enableDamping />
        <ErrorBoundary fallback={(err, reset) => <Label text={String(err)} onClick={reset} />}>
          <Suspense fallback={<Box wireframe />}>
            <Model src="a.glb" animation="walk" scale={2} />
          </Suspense>
        </ErrorBoundary>
        <Motion position={[0, 1, 0]} scale={1} initial={{ scale: 0 }}>
          <Crate key="a" position={[0, 0, 0]} label="箱" />
        </Motion>
        <Instances items={[{ position: [1, 0, 0], color: 'red' }]} onClick={(e) => void e.instanceId}>
          <coneGeometry args={[0.5, 1, 6]} />
          <meshStandardMaterial />
        </Instances>
        <Html text="hi" position={[0, 2, 0]} className="tag" />
        <primitive object={new THREE.Group()} />
        <color attach="background" args={['#000']} />
        <>
          <pointLight intensity={3} shadow-mapSize={[1024, 1024]} />
        </>
      </Studio>
    </Theme.Provider>
  );
}

const root = createRoot(document.body, { camera: { position: [0, 0, 5] }, frameloop: 'demand', shadows: true });
root.render(<App />);
root.state.invalidate();
useGame.getState().add();

// ---- 应该报错的写法 ----
// @ts-expect-error position 必须是三元组
<Crate position={[0, 0]} />;
// @ts-expect-error Model 必须有 src
<Model />;
// @ts-expect-error roughness 是数字
<meshStandardMaterial roughness="rough" />;
// @ts-expect-error frameloop 只有三个取值
createRoot(document.body, { frameloop: 'sometimes' });
// @ts-expect-error Provider 的 value 类型要对
<Theme.Provider value={1} />;
