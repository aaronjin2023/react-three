import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SAMPLE, TASK_MAX, TITLE_MAX, cleanTitle, moveTask, sanitize, slotOf, wrapTitle } from '../examples/src/board-model.js';

const ids = (tasks, status) => tasks.filter((t) => t.status === status).map((t) => t.id);

test('任务沙盘：示例数据本身通过检查', () => {
  assert.deepEqual(sanitize(SAMPLE), SAMPLE);
});

test('任务沙盘：标题去空白、截断，空标题不要', () => {
  assert.equal(cleanTitle('  写\n周报  '), '写 周报');
  assert.equal(cleanTitle('字'.repeat(TITLE_MAX + 9)).length, TITLE_MAX);
  assert.equal(cleanTitle('   '), null);
  assert.equal(cleanTitle(42), null);
});

test('任务沙盘：读回来的坏数据逐项丢掉，不是数组整个不要', () => {
  assert.equal(sanitize('[]'), null);
  assert.equal(sanitize({ length: 1 }), null);
  const ok = { id: 'a', title: '好的', project: 'site', status: 'todo', priority: 2 };
  const got = sanitize([
    ok,
    null,
    { ...ok, id: 'a' }, // 重复的 id
    { ...ok, id: 'b', project: 'nope' },
    { ...ok, id: 'c', status: 'later' },
    { ...ok, id: 'd', priority: '3' },
    { ...ok, id: 'e', title: '' },
    { ...ok, id: 7 },
    { ...ok, id: 'f', title: ' 多的字段不带走 ', extra: '<script>' },
  ]);
  assert.deepEqual(got, [ok, { ...ok, id: 'f', title: '多的字段不带走' }]);
  assert.equal(sanitize(Array.from({ length: TASK_MAX + 30 }, (_, i) => ({ ...ok, id: `n${i}` }))).length, TASK_MAX);
});

test('任务沙盘：挪任务——换状态、插到某个任务前面、同一状态里调顺序', () => {
  const tasks = [
    { id: 'a', status: 'todo' }, { id: 'b', status: 'doing' }, { id: 'c', status: 'todo' }, { id: 'd', status: 'doing' },
  ];
  assert.deepEqual(ids(moveTask(tasks, 'a', 'doing'), 'doing'), ['b', 'd', 'a']); // 默认放最后
  assert.deepEqual(ids(moveTask(tasks, 'a', 'doing', 'b'), 'doing'), ['a', 'b', 'd']);
  assert.deepEqual(ids(moveTask(tasks, 'a', 'doing', 'd'), 'doing'), ['b', 'a', 'd']);
  assert.deepEqual(ids(moveTask(tasks, 'c', 'todo', 'a'), 'todo'), ['c', 'a']); // 同一状态里往前挪
  assert.deepEqual(ids(moveTask(tasks, 'a', 'done', 'nope'), 'done'), ['a']); // before 不存在：放最后
  assert.deepEqual(ids(moveTask(tasks, 'a', 'todo', 'a'), 'todo'), ['c', 'a']); // 排在自己前面没有意义：放最后
  assert.equal(moveTask(tasks, 'a', 'doing').length, 4);
  assert.equal(moveTask(tasks, 'zz', 'doing'), tasks); // 没有这个任务：原样返回
  assert.equal(moveTask(tasks, 'a', 'nope'), tasks);
  assert.equal(tasks[0].status, 'todo'); // 不改原数组
});

test('任务沙盘：格位——2 列 5 排，满了往上摞', () => {
  assert.deepEqual(slotOf(0), { col: 0, row: 0, layer: 0 });
  assert.deepEqual(slotOf(3), { col: 1, row: 1, layer: 0 });
  assert.deepEqual(slotOf(9), { col: 1, row: 4, layer: 0 });
  assert.deepEqual(slotOf(10), { col: 0, row: 0, layer: 1 });
});

test('任务沙盘：标题折行——对半分，放不下用省略号', () => {
  const wide = (t) => [...t].length * 10; // 每个字 10 宽
  assert.deepEqual(wrapTitle(wide, '首页改版方案', 70), ['首页改版方案']);
  assert.deepEqual(wrapTitle(wide, '订阅消息模板申请', 70), ['订阅消息', '模板申请']); // 不是 7 + 1
  assert.deepEqual(wrapTitle(wide, 'fix login bug', 70), ['fix log', 'in bug']);
  const long = wrapTitle(wide, '字'.repeat(40), 70);
  assert.deepEqual(long, ['字'.repeat(7), `${'字'.repeat(6)}…`]);
  assert.ok(long.every((line) => wide(line) <= 70));
});
