import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  STEPS, approve, backOf, createFlow, describe, locked, modesOf, pause, progress, reject, reset, sanitizeModes, setMode, start, stepOnce,
  stepState, tick, travelSeconds,
} from '../examples/src/flow-model.js';

const at = (s) => s.steps[s.at]?.id;
const states = (s) => s.steps.map((_, i) => stepState(s, i));
// 一直走到停下来（等放行、暂停、走完）为止
const run = (s) => tick(s, 1000);

test('流程工坊：示例流程一路自动走到第一个关口，停下等人', () => {
  let s = createFlow();
  assert.equal(s.status, 'idle');
  assert.equal(tick(s, 5), s); // 没开始，时间不走
  s = start(s);
  assert.deepEqual([s.status, at(s), s.phase, s.from], ['running', 'collect', 'travel', -1]);
  assert.equal(stepState(s, 0), 'next');
  s = tick(s, travelSeconds(-1, 0));
  assert.deepEqual([s.phase, s.from, stepState(s, 0)], ['work', 0, 'active']);
  s = tick(s, 1.5);
  assert.equal(progress(s), 0.5);
  s = run(s);
  assert.deepEqual([s.status, at(s), s.phase], ['waiting', 'review', 'gate']);
  assert.deepEqual(states(s), ['done', 'done', 'done', 'waiting', 'pending', 'pending', 'pending']);
  assert.equal(run(s), s); // 等放行的时候时间不走
  assert.equal(start(s), s);
  assert.equal(pause(s), s);
});

test('流程工坊：一次给很长的时间和一小步一小步走，结果一样', () => {
  let small = start(createFlow());
  for (let i = 0; i < 2000; i++) small = tick(small, 1 / 60);
  assert.deepEqual(small, run(start(createFlow())));
  const s = start(createFlow());
  assert.equal(tick(s, 0), s);
  assert.equal(tick(s, -1), s);
  assert.equal(tick(s, NaN), s);
});

test('流程工坊：放行往下走，两个关口都放行就走完', () => {
  const idle = createFlow();
  assert.equal(approve(idle), idle); // 没在等放行：原样
  let s = approve(run(start(idle)));
  assert.deepEqual([s.status, at(s), s.phase, s.from], ['running', 'print', 'travel', 3]);
  s = run(s);
  assert.deepEqual([s.status, at(s)], ['waiting', 'deliver']);
  s = approve(s);
  assert.deepEqual([s.status, s.at, s.phase, s.from], ['done', STEPS.length, null, 6]);
  assert.ok(states(s).every((x) => x === 'done'));
  assert.equal(describe(s), '走完了');
  assert.equal(start(s).status, 'running'); // 走完了再按运行：从头来一轮
  assert.equal(start(s).marks.every((m) => m === null), true);
});

test('流程工坊：打回——退到指定的那一站，从那一站起重做', () => {
  let s = run(start(createFlow()));
  assert.equal(backOf(s, 3), 1); // 主编过目写了 back: 校对
  assert.equal(backOf(s, 2), 1); // 没写：退一站
  assert.equal(backOf(s, 0), 0); // 第一站：自己重做
  s = reject(s);
  assert.deepEqual([s.status, at(s), s.phase, s.from, s.rejected], ['running', 'proof', 'travel', 3, 1]);
  assert.deepEqual(states(s), ['done', 'next', 'pending', 'pending', 'pending', 'pending', 'pending']);
  assert.equal(s.t, 0);
  s = run(s);
  assert.deepEqual([s.status, at(s)], ['waiting', 'review']);
  assert.match(describe(s), /主编过目.*等你放行/);
  s = approve(run(approve(s)));
  assert.equal(describe(s), '走完了，打回过 1 次');
  assert.equal(reject(s), s); // 没在等放行：原样
});

test('流程工坊：暂停时间不走，接着运行从停下的地方继续', () => {
  let s = tick(start(createFlow()), travelSeconds(-1, 0) + 1);
  const paused = pause(s);
  assert.equal(paused.status, 'paused');
  assert.equal(tick(paused, 100), paused);
  assert.match(describe(paused), /^暂停：正在「收稿」/);
  s = start(paused);
  assert.deepEqual([s.status, s.t, at(s)], ['running', 1, 'collect']);
});

test('流程工坊：单步——做完一步就停；跑着的时候按是"这一步做完就停"；到关口要先放行', () => {
  let s = stepOnce(createFlow());
  assert.deepEqual([s.status, s.once], ['running', true]);
  s = run(s);
  assert.deepEqual([s.status, at(s), s.phase, s.once], ['paused', 'proof', 'travel', false]);
  assert.deepEqual(states(s).slice(0, 2), ['done', 'next']);
  assert.equal(describe(s), '暂停：下一站「校对」');
  assert.equal(describe(pause(tick(start(s), 0.3))), '暂停：去「校对」的路上');
  s = run(stepOnce(s));
  assert.deepEqual([s.status, at(s)], ['paused', 'typeset']);
  s = tick(start(s), 0.5); // 改成一直跑，再中途按单步
  assert.equal(s.once, false);
  s = run(stepOnce(s));
  assert.deepEqual([s.status, at(s)], ['paused', 'review']);
  s = run(stepOnce(s));
  assert.deepEqual([s.status, at(s), s.once], ['waiting', 'review', true]);
  assert.equal(stepOnce(s), s);
  s = approve(s);
  assert.deepEqual([s.status, at(s)], ['paused', 'print']);
});

test('流程工坊：跳过的步骤不停靠，全跳过就直接走完', () => {
  let s = setMode(setMode(createFlow(), 'collect', 'skip'), 'review', 'skip');
  s = start(s);
  assert.deepEqual([at(s), s.from], ['proof', -1]);
  assert.equal(stepState(s, 0), 'skipped');
  s = run(s);
  assert.deepEqual([s.status, at(s)], ['waiting', 'deliver']);
  assert.deepEqual(states(s), ['skipped', 'done', 'done', 'skipped', 'done', 'done', 'waiting']);

  const none = createFlow(STEPS, Object.fromEntries(STEPS.map((step) => [step.id, 'skip'])));
  const done = start(none);
  assert.deepEqual([done.status, done.from], ['done', -1]);
  assert.ok(states(done).every((x) => x === 'skipped'));
  assert.equal(stepOnce(none).status, 'done');
});

test('流程工坊：打回的落点被设成跳过，就落到它后面第一个不跳过的', () => {
  let s = run(start(createFlow()));
  s = reject(setMode(s, 'proof', 'skip'));
  assert.deepEqual([at(s), stepState(s, 1)], ['typeset', 'skipped']);
});

test('流程工坊：改模式——正在办的那一步不能改，别的随时能改，乱填的不理', () => {
  let s = createFlow();
  assert.equal(setMode(s, 'nope', 'gate'), s);
  assert.equal(setMode(s, 'collect', 'later'), s);
  assert.equal(setMode(s, 'collect', 'auto'), s); // 没变化：原样返回
  assert.equal(setMode(s, 'collect', 'gate').steps[0].mode, 'gate');
  assert.equal(s.steps[0].mode, 'auto'); // 不改原状态
  assert.equal(STEPS[0].mode, 'auto');

  s = start(s);
  assert.equal(locked(s, 0), true);
  assert.equal(setMode(s, 'collect', 'skip'), s);
  assert.equal(setMode(s, 'proof', 'gate').steps[1].mode, 'gate');
  s = run(setMode(s, 'proof', 'gate'));
  assert.deepEqual([s.status, at(s)], ['waiting', 'proof']); // 跑着的时候加的关口，走到就生效
  assert.equal(setMode(s, 'proof', 'auto'), s);
  assert.equal(locked(reset(s), 1), false);
});

test('流程工坊：重置回到起点，每步的模式留着', () => {
  let s = run(start(setMode(createFlow(), 'proof', 'gate')));
  s = reset(reject(s));
  assert.deepEqual([s.status, s.at, s.from, s.phase, s.t, s.rejected, s.once], ['idle', -1, -1, null, 0, 0, false]);
  assert.ok(s.marks.every((m) => m === null));
  assert.equal(modesOf(s).proof, 'gate');
  assert.equal(describe(s), '还没开始');
});

test('流程工坊：读回来的模式逐项检查', () => {
  assert.deepEqual(sanitizeModes(null), {});
  assert.deepEqual(sanitizeModes('skip'), {});
  assert.deepEqual(sanitizeModes(['skip']), {});
  assert.deepEqual(sanitizeModes({ collect: 'skip', proof: 'nope', ghost: 'gate', review: 7, __proto__: { print: 'skip' } }), { collect: 'skip' });
  const s = createFlow(STEPS, { collect: 'skip', proof: 'nope' });
  assert.deepEqual([s.steps[0].mode, s.steps[1].mode], ['skip', 'auto']);
  assert.deepEqual(sanitizeModes(modesOf(s)), modesOf(s));
});
