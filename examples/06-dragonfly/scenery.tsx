// 机械蜻蜓的布景：停机台、远景、沙尘天。三样都是摆上就行的小组件，不带状态。
import * as THREE from 'three';
import { useEffect, useThree } from 'qi3d';
import { Cylinder } from 'qi3d/kit';
import { M } from './look.ts';

/** 停机台：标线、编号、锈迹都在一张贴图里 */
export function Deck() {
  return (
    <group>
      <Cylinder args={[4.7, 4.9, 0.12, 96]} material={M.rusted} castShadow={false} />
      {/* 标线、编号、锈迹都画在一张贴图里 */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.062} material={M.pad} receiveShadow>
        <circleGeometry args={[4.68, 96]} />
      </mesh>
    </group>
  );
}

/** 远景：一片干裂的地，外面围一圈画出来的残楼 */
export function Wasteland() {
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} material={M.ground} receiveShadow>
        <circleGeometry args={[86, 64]} />
      </mesh>
      <mesh position-y={17} material={M.ruins}>
        <cylinderGeometry args={[86, 86, 34, 64, 1, true]} />
      </mesh>
    </>
  );
}

const ZENITH = new THREE.Color('#aab0b0'), HORIZON = new THREE.Color('#e6d6b4'), EARTH = new THREE.Color('#7a6a52');

/** 环境反射：一个沙尘天的穹顶。头顶灰白，地平线暖黄，脚下是地面返上来的土色 */
export function DustSky() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const dome = new THREE.SphereGeometry(40, 32, 16);
    const p = dome.attributes.position, tint = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 40;
      (y > 0 ? c.lerpColors(HORIZON, ZENITH, y ** 0.6) : c.lerpColors(HORIZON, EARTH, Math.min(1, -y * 4))).toArray(tint, i * 3);
    }
    dome.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    const sky = new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
    const pmrem = new THREE.PMREMGenerator(gl);
    const texture = pmrem.fromScene(new THREE.Scene().add(sky), 0.03).texture;
    const prev = scene.environment;
    scene.environment = texture;
    scene.environmentIntensity = 0.65; // 环境光压低，太阳照不到的一面才暗得下去
    return () => {
      scene.environment = prev;
      scene.environmentIntensity = 1;
      texture.dispose();
      pmrem.dispose();
      dome.dispose();
      sky.material.dispose();
    };
  }, [gl, scene]);
  return null;
}