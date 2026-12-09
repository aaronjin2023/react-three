// 改之前、改之后并排跑同一批场景，出一张对比表（写进 bench/RESULTS.md，也打到终端）。
//   node bench/compare.ts            三种规模都跑（十万那一档旧版要几分钟）
//   node bench/compare.ts 1000,10000 只跑这几种规模
// 改之前 = 提交 2f03496 的 src/（第一次跑时从 git 里取到 bench/.baseline/）；改之后 = 现在的源码编出来的 lib/。
import { execSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const BASE = '2f03496';
if (!existsSync(`${root}bench/.baseline/src`)) {
  mkdirSync(`${root}bench/.baseline`, { recursive: true });
  execSync(`git archive ${BASE} src | tar -x -C bench/.baseline`, { cwd: root });
}
execSync(`node ${root}node_modules/typescript/bin/tsc -p ${root}`, { stdio: 'inherit' });

// 十万那一档只跑跟规模关系最大的几项：旧版有几项随规模平方增长，全跑要半个多小时
const BIG = 'mount,unmount,rerender-same,store-select,store-is,frame-mount,frame-unmount,inst-mount,inst-one,inst-all,svg-mount,three-floor';
const sizes = (process.argv[2] ?? '1000,10000,100000').split(',').map(Number);

type Result = Record<string, { title: string; ms: number }>;
const node = (dir: string, n: number, only: string): string => {
  const args = ['--expose-gc', `${root}bench/run.ts`, `${root}${dir}`, 'js', String(n), only];
  const out = spawnSync(process.execPath, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1 << 24 });
  if (out.status !== 0) throw new Error(`bench/run.ts 没跑完：${dir} N=${n} ${only}`);
  return out.stdout;
};
const ALL: string[] = JSON.parse(node('lib', 1, '?'));
// 每个场景单独起一个进程：同一个进程里连着跑，前面场景留下的编译状态和内存排布会带偏后面的
// （最明显的是"推进一帧"：前面挂卸过几轮之后，引擎把常存活的分配点直接分进老生代，同一个物体的各部分被排散，能慢出三四成）
function run(dir: string, n: number, ids = n >= 100000 ? BIG.split(',') : ALL): Result {
  const all: Result = {};
  for (const id of ids) Object.assign(all, JSON.parse(node(dir, n, id)));
  return all;
}

// 旧版的代码不会变。十万那一档它要跑二十多分钟，量过的记在 bench/.baseline/ 里，以后只补没量过的场景（要重量就删掉那个文件）
function before(n: number): Result {
  if (n < 100000) return run('bench/.baseline/src', n);
  const file = `${root}bench/.baseline/results-${n}.json`;
  const known: Result = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const missing = BIG.split(',').filter((id) => !known[id]);
  if (missing.length) Object.assign(known, run('bench/.baseline/src', n, missing));
  writeFileSync(file, JSON.stringify(known, null, 1));
  return known;
}

const ms = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toFixed(3));
const times = (v: number) => (v >= 100 ? `${Math.round(v)}×` : v >= 10 ? `${v.toFixed(1)}×` : `${v.toFixed(2)}×`);

let doc = `# 性能对比\n\n改之前：提交 ${BASE}（JavaScript）。改之后：现在的源码（TypeScript，编成 lib/ 再跑）。\n`
  + `机器：${cpus()[0].model}，Node ${process.version}。每个场景先热身，再量至少 7 次取中间值；一次就要几秒的量 3 次。单位毫秒。\n`
  + `最后一行是参照：不用框架、直接用 three 建同样多的网格要多久，挂载再怎么省也省不过它。\n`
  + `同一个场景重跑，结果会上下浮动一两成（跑的时候机器上别干别的）。\n`
  + `十万那一档旧版要跑二十多分钟，它的结果量过一次就存在 bench/.baseline/results-100000.json 里接着用（旧版代码不会变；要重量就删掉这个文件）。\n`
  + `每个场景单独起一个进程量，互不影响。"推进一帧"和"指针移动"量的是跑起来之后的一次，时间花在 three 自己更新矩阵、做射线检测上，框架每帧做的事没变，这两项按持平看。\n`;
for (const n of sizes) {
  process.stderr.write(`\nN = ${n}：改之前\n`);
  const old = before(n);
  process.stderr.write(`N = ${n}：改之后\n`);
  const after = run('lib', n);
  doc += `\n## ${n.toLocaleString('en-US')} 个\n\n| 场景 | 改之前 | 改之后 | 快了多少 |\n| --- | ---: | ---: | ---: |\n`;
  for (const id in after) {
    const a = old[id], b = after[id];
    if (!a) continue;
    doc += `| ${b.title} | ${ms(a.ms)} | ${ms(b.ms)} | ${times(a.ms / b.ms)} |\n`;
  }
}
writeFileSync(`${root}bench/RESULTS.md`, doc);
console.log(doc);
