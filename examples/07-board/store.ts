// 任务沙盘的数据：木块摆在哪完全由 tasks 数组决定，拖到别的托盘就是改它的 status 和它在数组里的位置。
// 3D 里的木块和页面上的控件读写的是同一份；任务一变就存回浏览器本地。
import { createStore } from 'qi3d';
import { PROJECTS, SAMPLE, TASK_MAX, cleanTitle, moveTask, sanitize, shown } from './model.ts';
import type { Project, Status, Task } from './model.ts';

const KEY = 'qi3d-board-v1';
function load() {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? 'null')) ?? SAMPLE;
  } catch {
    return SAMPLE; // 存的东西坏了，或者浏览器不给读
  }
}
/** 写回本地，写不进去返回 false。shortcut: 两个标签页同时开会互相覆盖，接真数据源时换掉这一段 */
function save(tasks: Task[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(tasks));
    return true;
  } catch {
    return false;
  }
}

type Board = {
  tasks: Task[];
  /** 只看某个项目；null 是全部 */
  filter: Project | null;
  selected: string | null;
  /** 最近一次改动没存上（浏览器不让写本地存储） */
  unsaved: boolean;
  /** 给人看的一句提示；空串是没有 */
  notice: string;
  /** 加一个任务；标题是空的、项目不认识、或者放满了，返回 false */
  add(rawTitle: string, project: string): boolean;
  /** 改一个任务。改的值没验过，交给 sanitize 把关 */
  patch(id: string, changes: Partial<Record<keyof Task, unknown>>): void;
  move(id: string, status: Status, before?: string | null): void;
  remove(id: string): void;
  select(id: string | null): void;
  setFilter(filter: Project | null): void;
  /** 换回示例数据 */
  reset(): void;
  say(notice: string): void;
};

export const useBoard = createStore<Board>((set, get) => {
  /** 任务变了：收下，顺手存盘 */
  const keep = (tasks: Task[], more: Partial<Board> = {}) => set({ tasks, unsaved: !save(tasks), ...more });
  return {
    tasks: load(),
    filter: null,
    selected: null,
    unsaved: false,
    notice: '',
    add(rawTitle, project) {
      const title = cleanTitle(rawTitle), { tasks, filter } = get();
      const known = PROJECTS.find((p) => p.id === project)?.id;
      if (!title || tasks.length >= TASK_MAX || !known) return false;
      const id = `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      // 正筛着别的项目的话放开筛选，不然新木块加了却看不见
      keep([...tasks, { id, title, project: known, status: 'todo', priority: 2 }], { selected: id, filter: filter === known ? filter : null });
      return true;
    },
    patch(id, changes) {
      const tasks = get().tasks.map((t) => (t.id === id ? { ...t, ...changes } : t));
      const clean = sanitize(tasks);
      if (clean?.length === tasks.length) keep(clean); // 改坏了（空标题之类）就不收
    },
    move: (id, status, before) => keep(moveTask(get().tasks, id, status, before)),
    remove: (id) => keep(get().tasks.filter((t) => t.id !== id), { selected: null }),
    select(id) {
      const { tasks, filter } = get(), task = tasks.find((t) => t.id === id);
      set({ selected: task ? id : null, filter: task && !shown(task, filter) ? null : filter });
    },
    setFilter: (filter) => set({ filter }),
    reset: () => keep(SAMPLE, { selected: null, filter: null }),
    say: (notice) => set({ notice }),
  };
});
