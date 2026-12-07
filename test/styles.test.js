import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useGame } from '../examples/src/styles/host/game.js';
import { rng, smooth } from '../examples/src/styles/host/math.js';

const { begin, progress, lose, miss, notice, hint } = useGame.getState().actions;
const look = () => {
  const { count, status, toast } = useGame.getState();
  return { count, status, toast: toast?.text ?? null };
};

test('画风图鉴：数到目标这一局就结束，结果等动作落定了再出', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  begin({ goal: 2, hint: '点两下', win: '完成了' });
  assert.equal(useGame.getState().hint, '点两下');
  progress(1);
  assert.deepEqual(look(), { count: 1, status: 'playing', toast: null });
  progress(2);
  assert.deepEqual(look(), { count: 2, status: 'settling', toast: null });
  t.mock.timers.tick(469);
  assert.equal(look().status, 'settling');
  t.mock.timers.tick(1);
  assert.deepEqual(look(), { count: 2, status: 'over', toast: '完成了' });
  progress(1); // 结束之后的点按不再算
  assert.equal(look().count, 2);
});

test('画风图鉴：点错的提示过一会儿自己收掉，但不会收掉过关的结果', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  begin({ goal: 1, hint: '', win: '过关' });
  miss('还没到');
  assert.deepEqual(useGame.getState().toast, { text: '还没到', tone: 'danger' });
  t.mock.timers.tick(600);
  miss('再等等'); // 连着点错，按后一次重新计时
  t.mock.timers.tick(600);
  assert.equal(look().toast, '再等等');
  t.mock.timers.tick(450);
  assert.equal(look().toast, null);

  miss('差一点');
  progress(1);
  t.mock.timers.tick(470);
  assert.deepEqual(useGame.getState().toast, { text: '过关', tone: 'success' });
  t.mock.timers.tick(2000);
  assert.equal(look().toast, '过关');
});

test('画风图鉴：结果可以换一句；输了马上结束；留着不收的话要自己换掉', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  begin({ goal: 1, hint: '', win: '过关' });
  progress(1, '差一点，再来');
  t.mock.timers.tick(470);
  assert.deepEqual(useGame.getState().toast, { text: '差一点，再来', tone: 'success' });

  begin({ goal: 3, hint: '', win: '过关' });
  miss('错了');
  notice('走了一步'); // 换成留着不收的话，之前那句的定时器不能把它收掉
  t.mock.timers.tick(2000);
  assert.deepEqual(useGame.getState().toast, { text: '走了一步', tone: 'success' });
  notice();
  assert.equal(look().toast, null);
  hint('下一步');
  assert.equal(useGame.getState().hint, '下一步');
  lose('料不够了');
  assert.deepEqual(look(), { count: 0, status: 'over', toast: '料不够了' });
  progress(3); // 已经结束，不再算
  t.mock.timers.tick(1000);
  assert.deepEqual(look(), { count: 0, status: 'over', toast: '料不够了' });
});

test('画风图鉴：同一个种子画出同一张图，缓动不出界', () => {
  const a = rng(196), b = rng(196);
  const run = Array.from({ length: 5 }, () => a());
  assert.deepEqual(run, Array.from({ length: 5 }, () => b()));
  assert.ok(run.every((v) => v >= 0 && v < 1));
  assert.deepEqual([smooth(-1), smooth(0.5), smooth(2)], [0, 0.5, 1]);
});
