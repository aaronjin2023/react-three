// 任务沙盘的数据：纯函数，不碰 three 也不碰 DOM，所以能在 Node 里直接测。
export type Status = 'todo' | 'doing' | 'done';
export type Project = 'site' | 'app' | 'ops' | 'infra';
export type Priority = 1 | 2 | 3;
export type Task = { id: string; title: string; project: Project; status: Status; priority: Priority };

export const STATUSES: { id: Status; name: string }[] = [
  { id: 'todo', name: '待办' },
  { id: 'doing', name: '进行中' },
  { id: 'done', name: '完成' },
];
export const PROJECTS: { id: Project; name: string; color: string }[] = [
  { id: 'site', name: '官网改版', color: '#ab5642' },
  { id: 'app', name: '小程序', color: '#4a7b72' },
  { id: 'ops', name: '运营', color: '#bf9a48' },
  { id: 'infra', name: '基础设施', color: '#536c88' },
];
export const PRIORITIES: { id: Priority; name: string }[] = [{ id: 1, name: '低' }, { id: 2, name: '中' }, { id: 3, name: '高' }];
export const TITLE_MAX = 40, TASK_MAX = 120;
/** 筛着某个项目的时候，这个任务看不看得见 */
export const shown = (task: Task, filter: Project | null) => !filter || task.project === filter;

export const SAMPLE: Task[] = ([
  ['首页改版方案', 'site', 'doing', 3],
  ['导航栏适配手机', 'site', 'todo', 2],
  ['案例页文案校对', 'site', 'todo', 1],
  ['旧链接跳转表', 'site', 'done', 2],
  ['购物车接口联调', 'app', 'doing', 3],
  ['订阅消息模板申请', 'app', 'todo', 2],
  ['登录态过期处理', 'app', 'todo', 3],
  ['提审材料', 'app', 'done', 1],
  ['十二月活动排期', 'ops', 'doing', 2],
  ['会员日海报', 'ops', 'todo', 1],
  ['上月数据复盘', 'ops', 'done', 2],
  ['数据库备份演练', 'infra', 'todo', 3],
  ['日志保留策略', 'infra', 'todo', 1],
  ['证书续期', 'infra', 'done', 3],
] satisfies [string, Project, Status, Priority][]).map(([title, project, status, priority], i) => ({ id: `s${i + 1}`, title, project, status, priority }));

const has = <T>(list: { id: T }[], id: unknown): id is T => list.some((x) => x.id === id);

/** 标题：去掉首尾空白和换行，截到上限；空的返回 null */
export function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const title = raw.replace(/\s+/g, ' ').trim().slice(0, TITLE_MAX);
  return title || null;
}

/** 从 localStorage 读回来的东西不可信：逐项检查，坏的丢掉。整体不是数组就返回 null（调用方换成示例数据） */
export function sanitize(raw: unknown): Task[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>(), tasks: Task[] = [];
  for (const t of raw.slice(0, TASK_MAX)) {
    const title = cleanTitle(t?.title);
    if (!title || typeof t.id !== 'string' || !t.id || t.id.length > 40 || seen.has(t.id)) continue;
    if (!has(PROJECTS, t.project) || !has(STATUSES, t.status) || !has(PRIORITIES, t.priority)) continue;
    seen.add(t.id);
    tasks.push({ id: t.id, title, project: t.project, status: t.status, priority: t.priority });
  }
  return tasks;
}

/** 把任务挪到某个状态，排在 before 这个任务前面（不给就放最后）。数组顺序就是摆放顺序 */
export function moveTask(tasks: Task[], id: string, status: Status, before: string | null = null): Task[] {
  const task = tasks.find((t) => t.id === id);
  if (!task || !has(STATUSES, status)) return tasks;
  const rest = tasks.filter((t) => t.id !== id);
  const at = before == null ? -1 : rest.findIndex((t) => t.id === before);
  const moved = { ...task, status };
  return at < 0 ? [...rest, moved] : [...rest.slice(0, at), moved, ...rest.slice(at)];
}

// 每个托盘摆 2 列 × 5 排，摆满了往上摞一层
export const COLS = 2, ROWS = 5;
export const slotOf = (index: number) => ({ col: index % COLS, row: Math.floor(index / COLS) % ROWS, layer: Math.floor(index / (COLS * ROWS)) });

/**
 * 标题折成最多两行。一行放得下就一行；要两行就尽量对半分，免得第二行只剩一个字；第二行再放不下用省略号收尾。
 * wide(text) 返回这段字画出来有多宽（页面里是 canvas 的 measureText）。
 */
export function wrapTitle(wide: (text: string) => number, text: string, width: number): string[] {
  if (wide(text) <= width) return [text];
  const chars = [...text], join = (from: number, to?: number) => chars.slice(from, to).join('');
  let cut = 1;
  while (cut < chars.length - 1 && wide(join(0, cut)) < wide(text) / 2 && wide(join(0, cut + 1)) <= width) cut++;
  let rest = join(cut).trim();
  if (wide(rest) > width) {
    const kept = [...rest];
    while (kept.length && wide(`${kept.join('')}…`) > width) kept.pop();
    rest = `${kept.join('')}…`;
  }
  return [join(0, cut).trim(), rest];
}
