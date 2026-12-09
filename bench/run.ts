// 跑一个版本的全部场景，把每个场景的中位耗时（毫秒）以 JSON 打到标准输出。
//   node --expose-gc bench/run.ts <src 目录> <js|ts> [N] [只跑这些 id，逗号隔开；写 ? 只列出有哪些 id]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { scenarios, type Scenario } from './scenarios.ts';

const [dir, ext, n = '10000', only = ''] = process.argv.slice(2);
const load = (file: string) => import(pathToFileURL(resolve(dir, `${file}.${ext}`)).href);
const api = await load('index');
const svg = await load('svg/index');
const kit = await load('kit/index');
const gc: () => void = (globalThis as any).gc ?? (() => {});

const median = (xs: number[]) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function measure(s: Scenario): number {
  const sample = (reps: number) => {
    const state = s.prepare();
    gc();
    if (s.steady) s.run(state); // 刚回收完内存的头一次是冷的，不算在里面
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) s.run(state);
    const t = (performance.now() - t0) / reps;
    s.cleanup?.(state);
    return t;
  };
  const first = sample(1);
  if (first > 1500) return median([first, sample(1), sample(1)]); // 一次就要几秒的：量三次取中间，不另外热身
  for (let i = 0; i < 2; i++) sample(1); // 热身，让引擎把热路径编译好
  // 一次太快（不到 1 毫秒）的操作连做多次取平均，免得量的是计时器的误差
  const once = sample(1);
  const reps = s.once ? 1 : Math.max(s.steady ? 5 : 1, Math.min(2000, Math.ceil(1 / Math.max(once, 1e-4))));
  const times: number[] = [];
  const start = performance.now();
  while (times.length < 7 || (times.length < 40 && performance.now() - start < 1500)) times.push(sample(reps));
  return median(times);
}

if (only === '?') {
  console.log(JSON.stringify(scenarios(api, svg, kit, 1).map((s) => s.id)));
  process.exit(0);
}
const wanted = only ? new Set(only.split(',')) : null;
const out: Record<string, { title: string; ms: number }> = {};
for (const s of scenarios(api, svg, kit, Number(n))) {
  if (wanted && !wanted.has(s.id)) continue;
  out[s.id] = { title: s.title, ms: measure(s) };
  process.stderr.write(`  ${s.id.padEnd(15)} ${out[s.id].ms.toFixed(4)} ms\n`);
}
console.log(JSON.stringify(out));
