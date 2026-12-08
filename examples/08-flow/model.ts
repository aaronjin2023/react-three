// 流程工坊的数据：一条流程怎么往前走。纯函数，不碰 three 也不碰 DOM，所以能在 Node 里直接测。
// 状态不可变：每个操作返回新状态，做不了的操作原样返回旧状态。

export type Mode = 'auto' | 'gate' | 'skip';
export type Modes = Record<string, Mode>;
export type Step = { id: string; name: string; kind: string; seconds: number; mode: Mode; back?: string };
export type Mark = 'done' | 'skipped' | null;
export type StepState = 'next' | 'active' | 'waiting' | 'done' | 'skipped' | 'pending';
export type Flow = {
  steps: Step[];
  status: 'idle' | 'running' | 'paused' | 'waiting' | 'done';
  at: number;
  from: number;
  phase: 'travel' | 'work' | 'gate' | null;
  t: number;
  marks: Mark[];
  once: boolean;
  rejected: number;
};

export const MODES: { id: Mode; name: string }[] = [
  { id: 'auto', name: '自动' },
  { id: 'gate', name: '要人放行' },
  { id: 'skip', name: '跳过' },
];

// 示例流程：出一期小报。kind 决定这一站在纸模里长什么样；seconds 是这一步假装要干多久；
// back 是在这一站被打回时退到哪一站重做（不写就退一站）。改这个数组，场景和面板都跟着变。
export const STEPS: Step[] = [
  { id: 'collect', name: '收稿', kind: 'mail', seconds: 3, mode: 'auto' },
  { id: 'proof', name: '校对', kind: 'proof', seconds: 4, mode: 'auto' },
  { id: 'typeset', name: '排版', kind: 'type', seconds: 4, mode: 'auto' },
  { id: 'review', name: '主编过目', kind: 'desk', seconds: 2.5, mode: 'gate', back: 'proof' },
  { id: 'print', name: '印刷', kind: 'press', seconds: 5, mode: 'auto' },
  { id: 'bind', name: '装订', kind: 'bind', seconds: 3, mode: 'auto' },
  { id: 'deliver', name: '发行', kind: 'stand', seconds: 2.5, mode: 'gate', back: 'print' },
];

const isMode = (mode: unknown): mode is Mode => MODES.some((m) => m.id === mode);

/** 从 localStorage 读回来的"每步模式"不可信：只留认识的步骤和认识的模式 */
export function sanitizeModes(raw: unknown, steps: Step[] = STEPS): Modes {
  const modes: Modes = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return modes;
  const given = raw as Record<string, unknown>;
  for (const step of steps) {
    const mode = Object.hasOwn(given, step.id) ? given[step.id] : null;
    if (isMode(mode)) modes[step.id] = mode;
  }
  return modes;
}

/** 当前每步的模式，存盘用 */
export const modesOf = (s: Flow): Modes => Object.fromEntries(s.steps.map((step) => [step.id, step.mode]));

const fresh = (s: { steps: Step[] }): Flow => ({ ...s, status: 'idle', at: -1, from: -1, phase: null, t: 0, marks: s.steps.map(() => null), once: false, rejected: 0 });

/**
 * 一条流程的状态。
 *   status  idle 没开始 / running 在走 / paused 暂停 / waiting 等人放行 / done 走完
 *   at      正在办的那一步的下标（没开始是 -1，走完是 steps.length）
 *   from    小车现在停在哪一站，或者刚从哪一站出发（-1 是起点）
 *   phase   travel 在路上 / work 这一站在干活 / gate 干完了等放行
 *   t       这个阶段已经过了几秒
 *   marks   每一步这一轮的结果：null 还没到 / done 做完 / skipped 跳过
 *   once    单步：这一步做完就停
 */
export function createFlow(steps: Step[] = STEPS, modes: Modes = {}): Flow {
  return fresh({ steps: steps.map((step) => ({ ...step, mode: isMode(modes[step.id]) ? modes[step.id] : step.mode })) });
}

/** 小车从一站到另一站要走几秒（原地重做也给一点时间，免得画面上一闪而过） */
export const travelSeconds = (from: number, to: number) => 0.6 + 0.5 * Math.abs(to - from);

const need = (s: Flow) => (s.phase === 'travel' ? travelSeconds(s.from, s.at) : s.steps[s.at].seconds);

/** 当前阶段走了多少（0..1）；不在走的时候是 0 */
export const progress = (s: Flow) => (s.phase === 'travel' || s.phase === 'work' ? Math.min(1, s.t / need(s)) : 0);

// 去办第 index 步：一路上标成"跳过"的直接越过去；越过了最后一步就是走完
function enter(s: Flow, index: number): Flow {
  const marks = [...s.marks];
  let i = index;
  while (i < s.steps.length && s.steps[i].mode === 'skip') marks[i++] = 'skipped';
  if (i >= s.steps.length) return { ...s, marks, status: 'done', at: s.steps.length, phase: null, t: 0, once: false };
  return { ...s, marks, at: i, phase: 'travel', t: 0 };
}

// 这一步做完了：记一笔，去下一步；单步的话到这里停
function complete(s: Flow): Flow {
  const marks = s.marks.map((m, i) => (i === s.at ? 'done' : m));
  const next = enter({ ...s, marks, status: 'running' }, s.at + 1);
  return s.once && next.status === 'running' ? { ...next, status: 'paused', once: false } : next;
}

/** 时间往前走 dt 秒。一次给很长的 dt 也不会丢时间：多出来的带到下一个阶段 */
export function tick(s: Flow, dt: number): Flow {
  if (s.status !== 'running' || !(dt > 0)) return s;
  let left = dt;
  while (s.status === 'running') {
    const rest = need(s) - s.t;
    if (left < rest) return { ...s, t: s.t + left };
    left -= rest;
    if (s.phase === 'travel') s = { ...s, phase: 'work', t: 0, from: s.at };
    else if (s.steps[s.at].mode === 'gate') s = { ...s, status: 'waiting', phase: 'gate', t: 0 };
    else s = complete(s);
  }
  return s;
}

/** 运行：没开始或已走完就从头来一轮，暂停着就接着走 */
export function start(s: Flow): Flow {
  if (s.status === 'idle' || s.status === 'done') return enter({ ...fresh(s), status: 'running' }, 0);
  if (s.status === 'paused') return { ...s, status: 'running', once: false };
  return s;
}

export const pause = (s: Flow): Flow => (s.status === 'running' ? { ...s, status: 'paused', once: false } : s);

/** 单步：把当前这一步（或者下一步）做完就停。等放行的时候按它没用，得先放行或打回 */
export function stepOnce(s: Flow): Flow {
  if (s.status === 'waiting') return s;
  const next = s.status === 'running' ? s : start(s);
  return next.status === 'running' ? { ...next, once: true } : next;
}

/** 放行：只在等放行的时候有效 */
export const approve = (s: Flow): Flow => (s.status === 'waiting' ? complete(s) : s);

/** 打回到哪一站：这一步写了 back 且那一站在它前面，就去那一站；否则退一站（第一站就是自己重做） */
export function backOf(s: Flow, index: number) {
  const target = s.steps.findIndex((step) => step.id === s.steps[index].back);
  return target >= 0 && target <= index ? target : Math.max(0, index - 1);
}

/** 打回：从退回的那一站起，这一轮做过的都不算，重做 */
export function reject(s: Flow): Flow {
  if (s.status !== 'waiting') return s;
  const target = backOf(s, s.at);
  const marks = s.marks.map((m, i) => (i >= target ? null : m));
  return enter({ ...s, marks, status: 'running', rejected: s.rejected + 1 }, target);
}

/** 重置：回到起点，每步的模式留着 */
export const reset = (s: Flow): Flow => fresh(s);

/** 正在办的那一步（在路上、在干活、等放行都算）这一轮不能改模式，免得改到一半说不清算哪种 */
export const locked = (s: Flow, index: number) => index === s.at && s.status !== 'idle' && s.status !== 'done';

export function setMode(s: Flow, id: string, mode: unknown): Flow {
  const index = s.steps.findIndex((step) => step.id === id);
  if (index < 0 || !isMode(mode) || locked(s, index) || s.steps[index].mode === mode) return s;
  return { ...s, steps: s.steps.map((step, i) => (i === index ? { ...step, mode } : step)) };
}

/** 一步现在的样子：next 小车正往这儿来 / active 在干活 / waiting 等放行 / done / skipped / pending */
export function stepState(s: Flow, index: number): StepState {
  if (locked(s, index)) return s.phase === 'gate' ? 'waiting' : s.phase === 'work' ? 'active' : 'next';
  return s.marks[index] ?? 'pending';
}

/** 给人看的一句话 */
export function describe(s: Flow) {
  const step = s.steps[s.at], redo = s.rejected ? `，打回过 ${s.rejected} 次` : '';
  if (s.status === 'idle') return '还没开始';
  if (s.status === 'done') return `走完了${redo}`;
  if (s.status === 'waiting') return `「${step.name}」做完了，等你放行`;
  const parked = s.status === 'paused' && s.t === 0; // 单步停下时还没动身，不能说"在路上"
  const where = s.phase !== 'travel' ? `正在「${step.name}」` : parked ? `下一站「${step.name}」` : `去「${step.name}」的路上`;
  return `${s.status === 'paused' ? '暂停：' : ''}${where}${s.once ? '，做完这一步就停' : ''}${redo}`;
}
