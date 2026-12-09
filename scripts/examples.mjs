// 示例的构建与本地预览。源码在 examples/（一个示例一个目录），产物在 dist/，两边不混：
// 每个 main.tsx 打成同名位置的 main.js，页面、样式、模型、贴图原样拷过去，dist/ 整个就是能看的站点。
//   node scripts/examples.mjs           一次性构建（压缩）
//   node scripts/examples.mjs --serve   监听改动 + 本地服务（默认 5321 端口，PORT 可改）
import { spawn, spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const examples = `${root}examples`;
const serve = process.argv.includes('--serve');
// 原样拷过去的：页面、样式、模型、贴图、随素材走的许可
const COPY = ['.html', '.css', '.glb', '.png', '.txt'];
// 入口：目录页和每个示例目录里的 main.tsx（"不用构建"那一个没有），加上要拷的文件；拷的文件当入口，改了也会跟着重拷
const entryPoints = readdirSync(examples, { recursive: true })
  .filter((file) => /^([^\\/]+[\\/])?main\.tsx$/.test(file) || COPY.some((ext) => file.endsWith(ext)))
  .map((file) => `${examples}/${file}`);

const options = {
  entryPoints,
  outbase: examples,
  outdir: `${root}dist`,
  bundle: true,
  format: 'esm',
  splitting: true, // three 只打一份，各示例共用
  loader: Object.fromEntries(COPY.map((ext) => [ext, 'copy'])),
  jsx: 'automatic',
  jsxImportSource: 'qi3d',
  alias: { qi3d: `${root}src` },
  minify: !serve,
  sourcemap: serve,
  logLevel: 'info',
};

rmSync(options.outdir, { recursive: true, force: true }); // 分块文件名带哈希，不清会越积越多
// "不用构建"那一页直接引 lib/ 里编好的 JS（浏览器读不了 TS 源码）：先编一遍，预览时跟着源码重编
const tsc = [`${root}node_modules/typescript/bin/tsc`, '-p', root];
if (spawnSync(process.execPath, tsc, { stdio: 'inherit' }).status !== 0) process.exit(1);
if (serve) {
  const watcher = spawn(process.execPath, [...tsc, '--watch', '--preserveWatchOutput'], { stdio: 'inherit' });
  process.on('exit', () => watcher.kill());
  const ctx = await esbuild.context(options);
  await ctx.watch();
  // 服务开在仓库根上："不用构建"那一页的 import map 要够得着 lib/ 和 node_modules/
  const { port } = await ctx.serve({ servedir: root, port: Number(process.env.PORT) || 5321 });
  console.log(`示例：http://localhost:${port}/dist/`);
} else {
  await esbuild.build(options);
}
