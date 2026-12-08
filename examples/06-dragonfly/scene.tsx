// 机械蜻蜓的场景：天、光、镜头、蜻蜓、布景摆在一起。镜头转不转、拆分走到哪了，从 store 读。
import { useEffect, useFrame } from 'qi3d';
import { OrbitControls, Studio } from 'qi3d/kit';
import { Dragonfly } from './dragonfly.tsx';
import { HAZE } from './look.ts';
import { Deck, DustSky, Wasteland } from './scenery.tsx';
import { useRig } from './store.ts';

function Orbit() {
  const turn = useRig((s) => s.turn);
  // 仰角封顶在水平线，相机不会钻到地下
  return <OrbitControls target={[0, 2.2, -0.8]} autoRotate={turn} autoRotateSpeed={0.55} minDistance={4} maxDistance={34} maxPolarAngle={1.55} />;
}

/** 每帧让拆分程度朝目标走一步；开场先从散件装起来 */
function Conductor() {
  const step = useRig((s) => s.step), assemble = useRig((s) => s.assemble);
  useFrame((_, dt) => step(dt));
  useEffect(() => {
    const timer = setTimeout(assemble, 700);
    return () => clearTimeout(timer);
  }, []);
  return null;
}

export function Scene() {
  return (
    <>
      <color attach="background" args={[HAZE]} />
      <fog args={[HAZE, 24, 80]} />
      {/* 太阳压得低、从侧面来：影子拖得长，锈和接缝才显出来 */}
      <Studio ground={false} environment={false} size={16} sun={[-8, 6.5, 3]} intensity={1.1}>
        <DustSky />
        <Orbit />
        <Conductor />
        <Dragonfly />
        <Deck />
        <Wasteland />
      </Studio>
    </>
  );
}
