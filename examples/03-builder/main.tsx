// 积木：点哪儿砌哪儿。场景完全由 store 里的 blocks 数组决定——加一项多一块，删一项少一块。
import * as THREE from 'three';
import { createRoot, createStore, memo, useState } from 'qi3d';
import type { PointerEvent3D } from 'qi3d';
import { Motion, OrbitControls, Studio } from 'qi3d/kit';

const PALETTE = ['#e5482d', '#f2b134', '#3a8f7b', '#2f5bea', '#f3f1ea', '#15171a'];
const HALF = 8, TOP = 12;
type Cell = [x: number, y: number, z: number];
type Brick = { key: string; cell: Cell; color: string };
type Build = {
  color: string;
  blocks: Brick[];
  ghost: Cell | null;
  add(cell: Cell): void;
  remove(key: string): void;
  aim(cell: Cell | null): void;
};

const keyOf = (cell: Cell) => cell.join(',');

const START: Brick[] = ([
  [-1, 0, -1], [0, 0, -1], [1, 0, -1], [-1, 0, 0], [1, 0, 0], [-1, 0, 1], [0, 0, 1], [1, 0, 1],
  [-1, 1, -1], [1, 1, -1], [-1, 1, 1], [1, 1, 1], [-1, 2, -1], [0, 2, -1], [1, 2, -1], [-1, 2, 1], [0, 2, 1], [1, 2, 1], [-1, 2, 0], [1, 2, 0],
] satisfies Cell[]).map((cell, i) => ({ key: keyOf(cell), cell, color: PALETTE[[0, 1, 4][i % 3]] }));

const useBuild = createStore<Build>((set, get) => ({
  color: PALETTE[0],
  blocks: START,
  ghost: null,
  add(cell) {
    const key = keyOf(cell);
    const { blocks, color } = get();
    if (Math.abs(cell[0]) > HALF || Math.abs(cell[2]) > HALF || cell[1] < 0 || cell[1] > TOP) return;
    if (blocks.some((b) => b.key === key)) return;
    set({ blocks: [...blocks, { key, cell, color }], ghost: null });
  },
  remove: (key) => set({ blocks: get().blocks.filter((b) => b.key !== key), ghost: null }),
  aim(cell) {
    const ghost = get().ghost;
    if (cell ? ghost && keyOf(ghost) === keyOf(cell) : !ghost) return; // 格子没变就不触发更新
    set({ ghost: cell });
  },
}));
const { add, remove, aim } = useBuild.getState();

const CUBE = new THREE.BoxGeometry(0.96, 0.96, 0.96); // 所有积木共用一份几何
const neighbour = (cell: Cell, normal: THREE.Vector3): Cell => [cell[0] + Math.round(normal.x), cell[1] + Math.round(normal.y), cell[2] + Math.round(normal.z)];

const Block = memo(function Block({ id, cell, color }: { id: string; cell: Cell; color: string }) {
  const [hovered, setHovered] = useState(false);
  return (
    <Motion position={[cell[0], cell[1] + 0.5, cell[2]]} initial={{ scale: 0.3 }} stiffness={18}>
      <mesh
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          if (e.nativeEvent instanceof MouseEvent && e.nativeEvent.shiftKey) remove(id);
          else if (e.face) add(neighbour(cell, e.face.normal));
        }}
        onContextMenu={(e) => {
          e.stopPropagation();
          remove(id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerMove={(e) => { if (e.face) aim(neighbour(cell, e.face.normal)); }}
        onPointerOut={() => setHovered(false)}
      >
        <primitive object={CUBE} attach="geometry" />
        <meshStandardMaterial color={color} roughness={0.55} emissive={color} emissiveIntensity={hovered ? 0.25 : 0} />
      </mesh>
    </Motion>
  );
});

function Ghost() {
  const ghost = useBuild((s) => s.ghost);
  const color = useBuild((s) => s.color);
  if (!ghost) return null;
  return (
    <mesh position={[ghost[0], ghost[1] + 0.5, ghost[2]]}>
      <primitive object={CUBE} attach="geometry" />
      <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} />
    </mesh>
  );
}

function Ground() {
  const cellAt = (e: PointerEvent3D): Cell => [Math.round(e.point.x), 0, Math.round(e.point.z)];
  const side = HALF * 2 + 1;
  return (
    <>
      <mesh
        rotation-x={-Math.PI / 2}
        position-y={0.001}
        receiveShadow
        onClick={(e) => add(cellAt(e))}
        onPointerMove={(e) => aim(cellAt(e))}
        onPointerOut={() => aim(null)}
      >
        <planeGeometry args={[side, side]} />
        <meshStandardMaterial color="#ebe6da" roughness={1} />
      </mesh>
      <gridHelper args={[side, side, '#b9b2a2', '#d3ccbd']} position={[0, 0.004, 0]} />
    </>
  );
}

function App() {
  const blocks = useBuild((s) => s.blocks);
  return (
    <Studio background="#f2efe8" ground="#f2efe8" fog={[26, 60]} size={26}>
      <OrbitControls target={[0, 1, 0]} maxPolarAngle={1.5} minDistance={5} maxDistance={40} />
      <Ground />
      {blocks.map((b) => <Block key={b.key} id={b.key} cell={b.cell} color={b.color} />)}
      <Ghost />
    </Studio>
  );
}

createRoot(document.getElementById('stage')!, {
  camera: { position: [9, 8, 12], fov: 36 },
  onCreated: ({ canvas }) => canvas?.addEventListener('contextmenu', (e) => e.preventDefault()),
}).render(<App />);

// ---- 页面上的调色板和计数：普通 DOM，读写同一个 store ----
const palette = document.getElementById('palette')!;
for (const c of PALETTE) {
  const b = document.createElement('button');
  b.className = 'swatch';
  b.style.setProperty('--c', c);
  b.setAttribute('aria-label', `颜色 ${c}`);
  b.addEventListener('click', () => useBuild.setState({ color: c }));
  palette.append(b);
  useBuild.subscribe((s) => b.setAttribute('aria-pressed', String(s.color === c)));
}
const count = document.getElementById('count')!;
useBuild.subscribe((s) => { count.textContent = `${s.blocks.length} 块`; });
document.getElementById('clear')!.addEventListener('click', () => useBuild.setState({ blocks: [] }));
useBuild.setState({ color: PALETTE[0], blocks: [...START] }); // 触发一次，把按钮状态和计数对上
