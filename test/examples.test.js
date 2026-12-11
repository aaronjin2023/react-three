// 用户定的标准：示例从头到尾都是组件，靠数据驱动；不能一半是组件、另一半是手写的页面代码。
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const dir = (example) => new URL(`../examples/${example}/`, import.meta.url);
const read = (example, name) => readFileSync(new URL(name, dir(example)), 'utf8');
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const imports = (text) => [...text.matchAll(/^(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
const LIB = /^(three(\/addons\/.+)?|qi3d(\/(kit|paper|bricks|clay|dom|svg|svg\/kit))?)$/;

// 源码（examples/）和构建产物（dist/）分开放：页面引的是和它拷到同一处的 main.js，源码里不出现产物目录
const SCRIPT = '<script type="module" src="./main.js"></script>';
test('每个示例的页面引自己旁边的 main.js', () => {
  const built = readdirSync(new URL('../examples/', import.meta.url)).filter((name) => existsSync(new URL('main.tsx', dir(name))));
  assert.ok(built.length >= 9);
  for (const example of built) {
    const page = read(example, 'index.html');
    assert.ok(page.includes(SCRIPT), `${example}/index.html 没引 ./main.js`);
    assert.ok(!page.includes('dist/'), `${example}/index.html 还指着产物目录`);
  }
});

// ---- 已经改成新写法的示例 ----
const DONE = ['01-hello', '02-town', '03-builder', '04-model', '06-dragonfly', '07-board', '08-flow', '09-styles', '10-svg', '11-bricks', '12-clay'];
// 手写的页面代码：找节点、挂监听、改文字、订阅 store 再去改页面
// （setAttribute 不在里面：three 的几何体也有同名方法。挂在 window、媒体查询（media）上的监听不算：拖动、快捷键、"减少动效"这类 hook 要用，kit 的 useKeyboard 也是这么写的）
const BY_HAND = /\b(getElementById|querySelector(All)?|createElement|textContent|innerHTML|classList)\b|(?<!\b(window|media)\.)\baddEventListener\b|\.subscribe\(/;
const MOUNT = "createRoot(document.getElementById('app')!).render(<App />);";
// 只认属性的简单组件：除了库，只引自己目录里的数据文件（.ts）；不引 store，也不引别的组件文件
const SIMPLE = { '01-hello': ['box.tsx'], '02-town': ['parts.tsx'], '06-dragonfly': ['parts.tsx', 'scenery.tsx'], '07-board': ['parts.tsx'], '08-flow': ['parts.tsx'], '10-svg': ['parts.tsx'], '12-clay': ['parts.tsx'] };
const DATA = /^\.\/(?!store\.ts$)[\w-]+\.ts$/;

for (const example of DONE) {
  test(`${example}：页面只有一个挂载点，其余全是组件，没有手写的页面代码`, () => {
    const body = read(example, 'index.html').match(/<body[^>]*>([\s\S]*)<\/body>/)[1].trim().split('\n');
    assert.deepEqual(body, ['<div id="app"></div>', SCRIPT]);
    const main = code(read(example, 'main.tsx'));
    assert.ok(main.trimEnd().endsWith(MOUNT), 'main.tsx 的最后一句是挂载');
    for (const name of readdirSync(dir(example), { recursive: true }).filter((f) => /\.tsx?$/.test(f))) {
      const text = code(read(example, name)).replace(MOUNT, '');
      assert.equal(text.match(BY_HAND)?.[0], undefined, `${example}/${name} 里有手写的页面代码`);
    }
  });
}

for (const [example, files] of Object.entries(SIMPLE)) {
  test(`${example} 的简单组件只依赖库和数据，不碰 store`, () => {
    for (const name of files) {
      const text = code(read(example, name));
      for (const spec of imports(text)) assert.ok(LIB.test(spec) || DATA.test(spec), `${example}/${name} 引了 ${spec}`);
      assert.equal(text.match(/\bcreateStore\b|\buse[A-Z]\w*\.getState\b/)?.[0], undefined, `${example}/${name} 碰了 store`);
    }
  });
}

test('05-no-build：不构建的那一页也一样，页面只有一个挂载点，其余全是组件', () => {
  const page = read('05-no-build', 'index.html');
  assert.ok(page.match(/<body[^>]*>([\s\S]*)<\/body>/)[1].trim().startsWith('<div id="app"></div>\n<script type="importmap">'));
  const script = code(page.match(/<script type="module">([\s\S]*?)<\/script>/)[1]);
  const mount = "createRoot(document.getElementById('app')).render(h(App));";
  assert.ok(script.trimEnd().endsWith(mount), '最后一句是挂载');
  assert.equal(script.replace(mount, '').match(BY_HAND)?.[0], undefined, '05-no-build 里有手写的页面代码');
});
