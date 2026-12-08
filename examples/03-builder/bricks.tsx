// 积木地的零件。<Brick>、<Ground>、<Ghost> 各管一件事，只认属性；
// <Site> 把它们拼起来：积木和手里的颜色从 store 来，"指针指着哪一格"是它自己的状态。
import * as THREE from 'three';
import { memo, useCallback, useState } from 'qi3d';
import type { PointerEvent3D } from 'qi3d';
import { Motion, useHover } from 'qi3d/kit';
import { HALF, keyOf, useBuild } from './store.ts';
import type { Cell } from './store.ts';

const CUBE = new THREE.BoxGeometry(0.96, 0.96, 0.96); // 所有积木共用一份几何
const at = (cell: Cell): Cell => [cell[0], cell[1] + 0.5, cell[2]];
const beside = (cell: Cell, normal: THREE.Vector3): Cell => [cell[0] + Math.round(normal.x), cell[1] + Math.round(normal.y), cell[2] + Math.round(normal.z)];

type Handlers = {
  /** 这一格该砌 */
  onBuild?(cell: Cell): void;
  /** 指针指着这一格；离开是 null */
  onAim?(cell: Cell | null): void;
};

/** 一块积木：悬停会亮（它自己的状态）。点哪个面，报的就是那个面外的那一格；右键或按住 Shift 点是拆 */
export const Brick = memo(function Brick({ cell, color, onBuild, onAim, onRemove }: Handlers & { cell: Cell; color: string; onRemove?(cell: Cell): void }) {
  const [hovered, hover] = useHover();
  return (
    <Motion position={at(cell)} initial={{ scale: 0.3 }} stiffness={18}>
      <mesh
        geometry={CUBE}
        castShadow
        receiveShadow
        {...hover}
        onClick={(e) => {
          e.stopPropagation();
          if (e.nativeEvent instanceof MouseEvent && e.nativeEvent.shiftKey) onRemove?.(cell);
          else if (e.face) onBuild?.(beside(cell, e.face.normal));
        }}
        onContextMenu={(e) => {
          e.stopPropagation();
          e.nativeEvent?.preventDefault(); // 右键是拆，不要弹浏览器的菜单
          onRemove?.(cell);
        }}
        onPointerMove={(e) => { if (e.face) onAim?.(beside(cell, e.face.normal)); }}
      >
        <meshStandardMaterial color={color} roughness={0.55} emissive={color} emissiveIntensity={hovered ? 0.25 : 0} />
      </mesh>
    </Motion>
  );
});

/** 打了格子的地面，从 -half 格到 half 格 */
export function Ground({ half, onBuild, onAim }: Handlers & { half: number }) {
  const cellAt = (e: PointerEvent3D): Cell => [Math.round(e.point.x), 0, Math.round(e.point.z)];
  const side = half * 2 + 1;
  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position-y={0.001}
        receiveShadow
        onClick={(e) => onBuild?.(cellAt(e))}
        onPointerMove={(e) => onAim?.(cellAt(e))}
        onPointerOut={() => onAim?.(null)}
        onContextMenu={(e) => e.nativeEvent?.preventDefault()}
      >
        <planeGeometry args={[side, side]} />
        <meshStandardMaterial color="#ebe6da" roughness={1} />
      </mesh>
      <gridHelper args={[side, side, '#b9b2a2', '#d3ccbd']} position={[0, 0.004, 0]} />
    </>
  );
}

/** 还没砌的那一块的影子 */
export function Ghost({ cell, color }: { cell: Cell; color: string }) {
  return (
    <mesh geometry={CUBE} position={at(cell)}>
      <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
    </mesh>
  );
}

/** 积木地：store 里有几块就摆几块，指着哪一格就在哪一格显示影子 */
export function Site() {
  const blocks = useBuild((s) => s.blocks);
  const color = useBuild((s) => s.color);
  const add = useBuild((s) => s.add), remove = useBuild((s) => s.remove);
  const [aim, setAim] = useState<Cell | null>(null);
  // 下面三个函数一直是同一个，<Brick> 的 memo 才拦得住；指着的格子没变就不更新
  const aimAt = useCallback((cell: Cell | null) => setAim((was) => (was && cell && keyOf(was) === keyOf(cell) ? was : cell)), []);
  const build = useCallback((cell: Cell) => { add(cell); setAim(null); }, []);
  const knock = useCallback((cell: Cell) => { remove(cell); setAim(null); }, []);
  return (
    <>
      <Ground half={HALF} onBuild={build} onAim={aimAt} />
      {blocks.map((b) => <Brick key={b.key} cell={b.cell} color={b.color} onBuild={build} onRemove={knock} onAim={aimAt} />)}
      {aim && <Ghost cell={aim} color={color} />}
    </>
  );
}
