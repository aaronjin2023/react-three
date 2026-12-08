/** @jsxImportSource qi3d/dom */
// 流程工坊页面上的纸条：选中的那一步、步骤条、运行控制。
// 各自只订阅 store 里和自己有关的那一点：跑着的时候流程每帧都在变，重画的只有状态那一行。
import { Button, Sep, Toggle, useKey } from '../ui.tsx';
import { MODES, STEPS, approve, backOf, describe, locked, pause, progress, reject, reset, setMode, start, stepOnce, stepState } from './model.ts';
import type { Mode, StepState } from './model.ts';
import { useFlow } from './store.ts';

const STATE: Record<StepState, string> = { pending: '没到', next: '在路上', active: '在办', waiting: '等放行', done: '做完', skipped: '跳过' };
const NOTE: Record<Mode, string> = { auto: '做完自己往下走', gate: '做完停下，等你放行或打回', skip: '这一轮不停靠' };

function Notice() {
  const unsaved = useFlow((s) => s.unsaved);
  return <div class="notice slip" role="status">{unsaved ? '没存上：浏览器不让写本地存储，刷新后每一步的设置会回到默认' : null}</div>;
}

/** 选中的那一步：改它怎么过。没选中就不出现；正在办的那一步改不了 */
function StepEditor() {
  const index = useFlow((s) => s.flow.steps.findIndex((step) => step.id === s.selected));
  const mode = useFlow((s) => s.flow.steps[index]?.mode), lock = useFlow((s) => index >= 0 && locked(s.flow, index));
  const act = useFlow((s) => s.act), select = useFlow((s) => s.select);
  if (!mode) return null;
  const step = STEPS[index];
  return (
    <div class="slip step" role="group" aria-label="选中的这一步">
      <b>{index + 1} {step.name}</b>
      <span class="seg" role="group" aria-label="这一步怎么过">
        {MODES.map((m) => (
          <button key={m.id} type="button" aria-pressed={m.id === mode} disabled={lock} onClick={() => act(setMode, step.id, m.id)}>{m.name}</button>
        ))}
      </span>
      <span class="cap">{lock ? '正在办这一步，办完才能改' : NOTE[mode]}</span>
      <button type="button" class="close" aria-label="取消选中" onClick={() => select(null)}>×</button>
    </div>
  );
}

/** 步骤条上的一步：一个纸签。只订阅这一步的模式、状态、选没选中 */
function StepChip({ index }: { index: number }) {
  const { id, name } = STEPS[index];
  const mode = useFlow((s) => s.flow.steps[index].mode), state = useFlow((s) => stepState(s.flow, index));
  const selected = useFlow((s) => s.selected === id), select = useFlow((s) => s.select);
  const skip = mode === 'skip';
  return (
    <li>
      <button type="button" data-state={state} data-skip={skip} aria-pressed={selected} onClick={() => select(selected ? null : id)}>
        <span class="n">{index + 1}</span>
        <b>{name}</b>
        <small>{skip ? STATE.skipped : STATE[state] + (mode === 'gate' && state !== 'done' && state !== 'waiting' ? ' · 关口' : '')}</small>
      </button>
    </li>
  );
}

/** 状态那一行：一句话，底下一条进度（--p） */
function Status() {
  return <span class="status" role="status" style={{ '--p': useFlow((s) => progress(s.flow).toFixed(3)) }}>{useFlow((s) => describe(s.flow))}</span>;
}

/** 运行控制：哪个按钮能按，只看流程现在的状态 */
function RunControls() {
  const status = useFlow((s) => s.flow.status), act = useFlow((s) => s.act);
  // 到了关口：打回会退到哪一步
  const back = useFlow((s) => (s.flow.status === 'waiting' ? s.flow.steps[backOf(s.flow, s.flow.at)].name : null));
  const waiting = status === 'waiting';
  return (
    <div class="slip" role="group" aria-label="运行控制">
      <Status />
      <Button class="run" disabled={status === 'running' || waiting} onPress={() => act(start)}>
        {status === 'paused' ? '继续' : status === 'done' ? '再来一轮' : '运行'}
      </Button>
      <Button disabled={status !== 'running'} onPress={() => act(pause)}>暂停</Button>
      <Button disabled={waiting} onPress={() => act(stepOnce)}>单步</Button>
      <Sep />
      <Button class="approve" disabled={!waiting} onPress={() => act(approve)}>放行</Button>
      <Button class="reject" disabled={!waiting} onPress={() => act(reject)}>{back ? `打回到「${back}」` : '打回'}</Button>
      <Sep />
      <Button disabled={status === 'idle'} onPress={() => act(reset)}>重置</Button>
      <Toggle pressed={useFlow((s) => s.sound)} onPress={useFlow((s) => s.toggleSound)}>纸声</Toggle>
    </div>
  );
}

/** 页面上的全部纸条：顶上的提示，底下一摞（选中的那一步在上，步骤条居中，运行控制在下） */
export function Controls() {
  const select = useFlow((s) => s.select);
  useKey('Escape', () => select(null));
  return (
    <>
      <Notice />
      <div class="dock">
        <StepEditor />
        <nav class="slip" aria-label="流程的步骤">
          <ol class="steps">{STEPS.map((step, i) => <StepChip key={step.id} index={i} />)}</ol>
        </nav>
        <RunControls />
      </div>
    </>
  );
}
