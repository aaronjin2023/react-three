/** @jsxImportSource qi3d/dom */
// 任务沙盘页面上的控件。各自只读写 store 里和自己有关的那一项；打到一半的字、清单开没开，是组件自己的状态。
import { useEffect, useRef, useState } from 'qi3d/dom';
import { Choice, Confirm, Sep, Stat, Toggle, useKey } from '../ui.tsx';
import { PRIORITIES, PROJECTS, STATUSES, TASK_MAX, TITLE_MAX, cleanTitle } from './model.ts';
import type { Project, Task } from './model.ts';
import { useBoard } from './store.ts';

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p.id, label: p.name }));
const STATUS_OPTIONS = STATUSES.map((s) => ({ value: s.id, label: s.name }));
const colorOf = (project: Project) => PROJECTS.find((p) => p.id === project)!.color;

/** 项目的色点 */
const Dot = ({ color }: { color: string }) => <i class="dot" style={{ background: color }} />;
const ProjectOptions = () => PROJECTS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>);

/** 顶上的一句提示：没存上的警告一直挂着，别的过六秒自己收掉 */
function Notice() {
  const unsaved = useBoard((s) => s.unsaved), notice = useBoard((s) => s.notice), say = useBoard((s) => s.say);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => say(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  return <div class="notice" role="status">{unsaved ? '没存上：浏览器不让写本地存储，刷新后这次的改动会丢' : notice || null}</div>;
}

/** 新建任务：标题和项目先记在自己这儿，提交了才进 store */
function NewTask() {
  const add = useBoard((s) => s.add), say = useBoard((s) => s.say), filter = useBoard((s) => s.filter);
  const [title, setTitle] = useState(''), [project, setProject] = useState<string>(PROJECTS[0].id);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (filter) setProject(filter); }, [filter]); // 正筛着哪个项目，新任务就默认归它
  return (
    <form
      style="display: contents"
      onSubmit={(e) => {
        e.preventDefault();
        if (!cleanTitle(title)) input.current?.focus();
        else if (add(title, project)) setTitle('');
        else say(`最多放 ${TASK_MAX} 个任务，先清掉几个再加`);
      }}
    >
      <input ref={input} type="text" maxlength={TITLE_MAX} placeholder="新任务…" aria-label="新任务的标题" autocomplete="off" value={title} onInput={(e) => setTitle(e.currentTarget.value)} />
      <select aria-label="新任务的项目" value={project} onChange={(e) => setProject(e.currentTarget.value)}><ProjectOptions /></select>
      <button type="submit">添加</button>
    </form>
  );
}

/** 只看某个项目（顺带当图例） */
function Filters() {
  const filter = useBoard((s) => s.filter), setFilter = useBoard((s) => s.setFilter);
  return (
    <span role="group" aria-label="只看某个项目" style="display: contents">
      <Toggle pressed={filter === null} onPress={() => setFilter(null)}>全部</Toggle>
      {PROJECTS.map((p) => <Toggle key={p.id} pressed={filter === p.id} onPress={() => setFilter(p.id)}><Dot color={p.color} />{p.name}</Toggle>)}
    </span>
  );
}

function Stats() {
  return <Stat>{useBoard((s) => s.tasks.length)} 项 · 完成 {useBoard((s) => s.tasks.filter((t) => t.status === 'done').length)}</Stat>;
}

/** 选中的任务：改标题、项目、优先级、放在哪，或者删掉 */
function TaskEditor({ task }: { task: Task }) {
  const patch = useBoard((s) => s.patch), move = useBoard((s) => s.move), remove = useBoard((s) => s.remove), select = useBoard((s) => s.select);
  // 标题先记在自己这儿：正打着字时不拿 store 里整理过的标题顶回来（不然空格打不进去）；删空了先不收，离开输入框时写回原标题
  const [title, setTitle] = useState(task.title);
  return (
    <div class="strip" role="group" aria-label="选中的任务">
      <input
        type="text" maxlength={TITLE_MAX} aria-label="标题" value={title}
        onInput={(e) => {
          setTitle(e.currentTarget.value);
          if (cleanTitle(e.currentTarget.value)) patch(task.id, { title: e.currentTarget.value });
        }}
        onBlur={() => setTitle(task.title)}
      />
      <select aria-label="项目" value={task.project} onChange={(e) => patch(task.id, { project: e.currentTarget.value })}><ProjectOptions /></select>
      <span class="cap" id="cap-priority">优先级</span>
      <span class="seg" role="group" aria-labelledby="cap-priority">
        <Choice options={PRIORITY_OPTIONS} value={task.priority} onPick={(priority) => { if (priority !== task.priority) patch(task.id, { priority }); }} />
      </span>
      <span class="cap" id="cap-status">放在</span>
      <span class="seg" role="group" aria-labelledby="cap-status">
        <Choice options={STATUS_OPTIONS} value={task.status} onPick={(status) => { if (status !== task.status) move(task.id, status); }} />
      </span>
      <Confirm class="remove" label="删除" onConfirm={() => remove(task.id)} />
      <button type="button" class="close" aria-label="取消选中" onClick={() => select(null)}>×</button>
    </div>
  );
}

/** 没选中就不出现；换了一个任务就是一条新的编辑条（打到一半的标题不带过去） */
function Editor() {
  const task = useBoard((s) => s.tasks.find((t) => t.id === s.selected));
  return task ? <TaskEditor key={task.id} task={task} /> : null;
}

/** 清单：不用鼠标也能选中任务 */
function TaskList({ open }: { open: boolean }) {
  const tasks = useBoard((s) => s.tasks), selected = useBoard((s) => s.selected), select = useBoard((s) => s.select), reset = useBoard((s) => s.reset);
  return (
    <aside class="drawer" id="list" aria-label="任务清单" hidden={!open}>
      {open && STATUSES.map((status) => {
        const items = tasks.filter((t) => t.status === status.id);
        return (
          <section key={status.id}>
            <h2>{status.name} {items.length}</h2>
            <ul>
              {items.map((t) => (
                <li key={t.id}>
                  <button type="button" aria-pressed={t.id === selected} onClick={() => select(t.id)}><Dot color={colorOf(t.project)} />{t.title}</button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <Confirm class="reset" label="恢复示例数据" onConfirm={reset} />
    </aside>
  );
}

/** 页面上的全部控件：顶上的提示、右边的清单、底下一摞（选中任务的编辑条在上，常驻的工具条在下）。清单开没开是它自己的状态 */
export function Controls() {
  const [listOpen, setListOpen] = useState(false);
  const select = useBoard((s) => s.select);
  useKey('Escape', () => select(null));
  return (
    <>
      <Notice />
      <TaskList open={listOpen} />
      <div class="dock">
        <Editor />
        <div class="bar">
          <NewTask />
          <Sep />
          <Filters />
          <Sep />
          <button type="button" aria-pressed={listOpen} aria-controls="list" onClick={() => setListOpen(!listOpen)}>清单</button>
          <Stats />
        </div>
      </div>
    </>
  );
}
