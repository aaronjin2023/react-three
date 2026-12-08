// 首页那面墙：砖的位置是算出来的，"砌到第几块"是一个 useState，其余都交给 <Motion> 去补过程。
import { createRoot, useEffect, useState } from 'qi3d';
import { Box, Motion, OrbitControls, Studio } from 'qi3d/kit';

const COLS = 7, ROWS = 6, TOTAL = COLS * ROWS;
const REDS = ['#e5482d', '#d8402a', '#ee6a4a', '#c73a24', '#e95a3a'];

function Brick({ index, placed }: { index: number; placed: boolean }) {
  const [hovered, setHovered] = useState(false);
  const [knocked, setKnocked] = useState(false);
  const row = Math.floor(index / COLS), col = index % COLS;
  const x = (col - (COLS - 1) / 2 + (row % 2 ? 0.5 : 0)) * 1.05;
  const y = row * 0.55 + 0.26;
  const here = placed && !knocked;

  useEffect(() => {
    if (!placed) setKnocked(false); // 整面墙重砌时，被敲掉的砖回来
  }, [placed]);

  return (
    <Motion
      position={[x, here ? y : y + 5, knocked ? -3 : 0]}
      rotation={[knocked ? -1.2 : 0, 0, 0]}
      scale={here ? 1 : 0}
      initial={{ position: [x, y + 5, 0], scale: 0 }}
      stiffness={7}
    >
      <Box
        args={[1, 0.5, 0.5]}
        color={hovered ? '#15171a' : REDS[(index * 7 + row) % REDS.length]}
        roughness={0.8}
        onClick={(e) => {
          e.stopPropagation();
          setKnocked(true);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      />
    </Motion>
  );
}

function Wall() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    // 砌满后停一会儿，拆掉重来
    const id = setInterval(() => setCount((c) => (c > TOTAL + 70 ? 0 : c + 1)), 80);
    return () => clearInterval(id);
  }, []);
  return Array.from({ length: TOTAL }, (_, i) => <Brick key={i} index={i} placed={i < count} />);
}

createRoot(document.getElementById('wall')!, { camera: { position: [3.8, 3.6, 13.5], fov: 42 } }).render(
  <Studio ground="shadow" size={16} sun={[-6, 10, -5]} intensity={1.25}>
    <OrbitControls target={[0.3, 1.4, 0]} enableZoom={false} enablePan={false} maxPolarAngle={1.5} minPolarAngle={0.9} />
    <Wall />
  </Studio>,
);
