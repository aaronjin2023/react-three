// 任务沙盘的零件：木块、托盘、牌子、落点的记号、桌子和桌上的小东西。各管一件事，只认属性，不知道 store。
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { extend, memo, useEffect, useMemo, useState } from 'qi3d';
import { Box, Cylinder, Label, Motion, useCursor } from 'qi3d/kit';
import { BLOCK, HEIGHT, TRAY, TRAY_GAP, TRAY_Z, WALL, zoneX } from './layout.ts';
import type { Press, Vec3 } from './layout.ts';
import { BLOCK_GEO, M, SANS, hash, labelTexture, std } from './look.ts';
import type { Priority, Project } from './model.ts';

extend({ RoundedBoxGeometry }); // 之后就能写 <roundedBoxGeometry>

/** 一块木块：顶上贴着纸签，优先级越高越厚。悬停是它自己的状态；按下去的时候报出抓在哪 */
type BlockProps = {
  id: string; title: string; project: Project; priority: Priority; done: boolean; x: number; y: number; z: number; mode: 'held' | 'picked' | 'rest';
  onPress(press: Press): void; // 要是稳定的引用，木块才不会跟着重画
};

export const Block = memo(function Block({ id, title, project, priority, done, x, y, z, mode, onPress }: BlockProps) {
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && mode !== 'held', 'grab');
  const mats = useMemo(() => {
    const side = M.side[project];
    return [side, side, std({ map: labelTexture(title, project, priority, done), roughness: 0.8 }), M.maple, side, side];
  }, [title, project, priority, done]);
  useEffect(() => () => {
    mats[2].map?.dispose();
    mats[2].dispose();
  }, [mats]);

  const lift = mode === 'held' ? 0.9 : mode === 'picked' ? 0.3 : hovered ? 0.06 : 0;
  const yaw = mode === 'held' ? 0 : ((hash(id) % 100) / 100 - 0.5) * 0.08; // 手摆的，不会那么正
  return (
    <Motion position={[x, y + lift, z]} rotation={[0, yaw, 0]} stiffness={mode === 'held' ? 30 : 11} initial={{ position: [x, y + 2.2, z] }}>
      <mesh
        position-y={HEIGHT[priority] / 2}
        castShadow
        receiveShadow
        geometry={BLOCK_GEO[priority]}
        material={mats}
        onPointerDown={(e) => {
          const native = e.nativeEvent as PointerEvent | null; // 这里只会是 pointerdown
          if (native?.button) return; // 只认主键
          e.stopPropagation();
          const { clientX = 0, clientY = 0 } = native ?? {};
          // 记下抓在木块的哪个位置，拖的时候木块不会跳到指针正中
          onPress({ id, x: clientX, y: clientY, planeY: e.point.y, dx: x - e.point.x, dz: z - e.point.z });
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      />
    </Motion>
  );
});

export function Tray({ zone }: { zone: number }) {
  const [w, d] = TRAY, [t, h] = WALL;
  const wall = (key: string, position: Vec3, size: Vec3) => (
    <mesh key={key} position={position} castShadow receiveShadow material={M.beech}>
      <roundedBoxGeometry args={[...size, 3, 0.05]} />
    </mesh>
  );
  return (
    <group position={[zoneX(zone), 0, TRAY_Z]}>
      <mesh rotation-x={-Math.PI / 2} position-y={0.02} receiveShadow material={M.felt[zone]}>
        <planeGeometry args={[w, d]} />
      </mesh>
      {wall('l', [-(w + t) / 2, h / 2, 0], [t, h, d + t * 2])}
      {wall('r', [(w + t) / 2, h / 2, 0], [t, h, d + t * 2])}
      {wall('b', [0, h / 2, -(d + t) / 2], [w, h, t])}
      {wall('f', [0, h / 2, (d + t) / 2], [w, h, t])}
    </group>
  );
}

/** 托盘后面立的小牌子：名字和这一盘里有几块 */
export function Sign({ zone, text }: { zone: number; text: string }) {
  return (
    <group position={[zoneX(zone), 0, TRAY_Z - TRAY[1] / 2 - WALL[0] - 0.66]}>
      <mesh position-y={0.08} castShadow receiveShadow material={M.beech}>
        <roundedBoxGeometry args={[1.5, 0.16, 0.56, 3, 0.04]} />
      </mesh>
      <group position-y={0.14} rotation-x={-0.36}>
        <mesh position-y={0.44} castShadow receiveShadow material={M.sign}>
          <roundedBoxGeometry args={[2.7, 0.88, 0.1, 3, 0.04]} />
        </mesh>
        <Label billboard={false} text={text} size={0.5} color="#2e241b" font={`800 96px ${SANS}`} position={[0, 0.44, 0.056]} />
      </group>
    </group>
  );
}

export function SlotMark({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <mesh position={[x, y + 0.035, z]} rotation-x={-Math.PI / 2} material={M.mark}>
      <planeGeometry args={[BLOCK[0] + 0.24, BLOCK[1] + 0.24]} />
    </mesh>
  );
}

/** 桌子和远处的地 */
export function Desk() {
  return (
    <>
      <mesh position-y={-0.35} receiveShadow material={[M.edge, M.edge, M.table, M.edge, M.edge, M.edge]}>
        <roundedBoxGeometry args={[40, 0.7, 26, 3, 0.1]} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-9} material={M.floor}>
        <circleGeometry args={[90, 48]} />
      </mesh>
    </>
  );
}

// 桌上的小东西：盖"完成"的印章和印泥，两块还没写字的木块。摆在牌子之间的空当里
export function DeskProps() {
  const gap = (TRAY[0] + TRAY_GAP) / 2, z = TRAY_Z - TRAY[1] / 2 - WALL[0] - 0.8;
  return (
    <>
      <group position={[gap - 0.45, 0, z]} rotation-y={-0.16}>
        <Box args={[1.3, 0.16, 0.92]} position={[0, 0.08, 0]} color="#3a3531" roughness={0.5} metalness={0.4} />
        <Box args={[1.14, 0.05, 0.76]} position={[0, 0.165, 0]} color="#8a2e24" roughness={0.95} />
        <group position={[1.08, 0, 0.12]}>
          <Cylinder args={[0.3, 0.33, 0.26, 24]} position={[0, 0.13, 0]} material={M.beech} />
          <Cylinder args={[0.13, 0.2, 0.5, 20]} position={[0, 0.5, 0]} material={M.beech} />
          <Cylinder args={[0.2, 0.15, 0.16, 20]} position={[0, 0.82, 0]} color="#8a2e24" roughness={0.6} />
        </group>
      </group>
      {[[0, 0, 0.1], [0.1, HEIGHT[2], -0.14]].map(([x, y, yaw], i) => (
        <mesh key={i} position={[-gap + x, y + HEIGHT[2] / 2, z - 0.1]} rotation-y={yaw} castShadow receiveShadow geometry={BLOCK_GEO[2]} material={M.maple} />
      ))}
    </>
  );
}
