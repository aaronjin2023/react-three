// 示例的构建与本地预览：把 examples/src/*.jsx 打包到 examples/dist。
//   node scripts/examples.mjs           一次性构建（压缩）
//   node scripts/examples.mjs --serve   监听改动 + 本地服务（默认 5321 端口，PORT 可改）
import { readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const serve = process.argv.includes('--serve');
const entryPoints = readdirSync(`${root}examples/src`).filter((f) => f.endsWith('.jsx')).map((f) => `${root}examples/src/${f}`);

const options = {
  entryPoints,
  outdir: `${root}examples/dist`,
  bundle: true,
  format: 'esm',
  splitting: true, // three 只打一份，各示例共用
  jsx: 'automatic',
  jsxImportSource: 'qi3d',
  alias: { qi3d: `${root}src`, papercraft: `${root}examples/vendor/papercraft` }, // papercraft：示例 08 用的纸模渲染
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
