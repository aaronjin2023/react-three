// 一整个花园：照 data.ts 把零件摆到板上，外面套一层定格。一秒几格、抖不抖从 store 来。
import { StopMotion } from 'qi3d/clay';
import { BOARD_SIZE, FLOWERS, GRASS, MUSHROOMS, PEBBLES } from './data.ts';
import { Board, Flower, Grass, Mushroom, Pebble, Snail, Tree } from './parts.tsx';
import { useGarden } from './store.ts';

export function Garden() {
  const fps = useGarden((s) => s.fps), boil = useGarden((s) => s.boil);
  return (
    <StopMotion fps={fps} boil={boil}>
      {/* 板的顶面是 y = 0：整个花园抬起一块板的厚度，板底正好落在桌面上 */}
      <group position={[0, BOARD_SIZE[1], 0]}>
        <Board />
        <Snail at={[-1.3, 0, 1.3]} turn={-0.1} />
        <Tree at={[-4.5, 0, -2.4]} turn={0.4} seed={70} />
        {MUSHROOMS.map((mushroom) => <Mushroom key={mushroom.seed} {...mushroom} />)}
        {FLOWERS.map((flower) => <Flower key={flower.seed} {...flower} />)}
        {PEBBLES.map((pebble) => <Pebble key={pebble.seed} {...pebble} />)}
        {GRASS.map((tuft) => <Grass key={tuft.seed} {...tuft} />)}
      </group>
    </StopMotion>
  );
}
