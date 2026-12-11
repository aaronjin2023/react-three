// 桌上的那一摊：一张底板，和照图纸搭的小屋。搭到第几块从 store 来，怎么落、怎么扣是 <Bricks> 自己的事。
import { useEffect } from 'qi3d';
import { Bricks, PLATE, clack } from 'qi3d/bricks';
import type { Brick } from 'qi3d/bricks';
import { BASE, MODEL } from './model.ts';
import { TOTAL, useTable } from './store.ts';

const click = (brick: Brick) => clack(brick.size[0] * brick.size[1]);

export function Yard() {
  const built = useTable((s) => s.built), sound = useTable((s) => s.sound), build = useTable((s) => s.build);
  useEffect(() => { build(TOTAL); }, []); // 先把空底板画出来，再开始搭
  return (
    // 底板占的是第 -1 层：整摊往上抬一层，底板的底面正好落在桌面上
    <group position={[0, PLATE, 0]}>
      <Bricks bricks={BASE} />
      <Bricks bricks={MODEL} built={built} onPlace={sound ? click : undefined} />
    </group>
  );
}
