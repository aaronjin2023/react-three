// 示例的构建与本地预览：examples 下每个示例一个目录，各自的 main.tsx 打包到 examples/dist/<目录>/main.js。
//   node scripts/examples.mjs           一次性构建（压缩）
//   node scripts/examples.mjs --serve   监听改动 + 本地服务（默认 5321 端口，PORT 可改）
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const examples = `${root}examples`;
const serve = process.argv.includes('--serve');
// 目录页自己的 main.tsx，加上每个示例目录里的 main.tsx（"不用构建"那一个没有）
const entryPoints = ['.', ...readdirSync(examples)].map((dir) => `${examples}/${dir}/main.tsx`).filter(existsSync);

const options = {
  entryPoints,
  outbase: examples,
  outdir: `${examples}/dist`,
  bundle: true,
  format: 'esm',
  splitting: true, // three 只打一份，各示例共用
  jsx: 'automatic',
  jsxImportSource: 'qi3d',
  alias: { qi3d: `${root}src`, papercraft: `${examples}/08-flow/papercraft` }, // papercraft：示例 08 用的纸模渲染，它自己的文件之间也用这个名字互相引用
  minify: !serve,
  sourcemap: serve,
  logLevel: 'info',
};

if (serve) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: root, port: Number(process.env.PORT) || 5321 });
  console.log(`示例：http://localhost:${port}/examples/`);
} else {
  rmSync(options.outdir, { recursive: true, force: true }); // 分块文件名带哈希，不清会越积越多
  await esbuild.build(options);
}
