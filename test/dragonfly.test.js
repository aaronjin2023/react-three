// 机械蜻蜓的 store：拆分程度怎么朝目标走、单独拔出来的零件怎么记。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useRig } from '../examples/06-dragonfly/store.ts';

test('拆分程度朝目标匀速走，到了就停，不会走过头', () => {
  const rig = useRig.getState();
  rig.setExplode(1);
  rig.assemble();
  rig.step(1.1);
  assert.ok(Math.abs(useRig.getState().explode - 0.5) < 1e-9);
  rig.step(5);
  assert.equal(useRig.getState().explode, 0);
  const settled = useRig.getState();
  rig.step(1);
  assert.equal(useRig.getState(), settled, '到了以后不再改状态');
});

test('点零件单独拔出来，再点装回去；换方向时全部装回去', () => {
  const rig = useRig.getState();
  rig.setExplode(0);
  rig.pull('skull');
  rig.pull('neck');
  rig.pull('neck');
  assert.deepEqual(useRig.getState().pulled, { skull: true, neck: false });
  rig.toggle();
  assert.deepEqual(useRig.getState(), { ...useRig.getState(), target: 1, explode: 0, pulled: {} });
  rig.pull('skull');
  rig.restore();
  assert.deepEqual(useRig.getState().pulled, {});
});
