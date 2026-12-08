import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRoot, h } from '../src/index.js';
import { BoxFold, Card, Cross, FlapSpring, Ground, PaperCamera, PaperLights, PaperStage, Popup, clipHalf, lensFor, shape, useFold, windSway } from '../src/paper/index.js';
import { planYard } from '../examples/08-flow/plan.ts';

const FLAT = -Math.PI / 2 + 0.01;
const near = (a, b, e = 1e-3) => assert.ok(Math.abs(a - b) < e, `${a} 应该约等于 ${b}`);
const tick = () => new Promise((r) => setTimeout(r, 0));
// 没有画布的环境：卡片用素色的纸，结构、折页和机位照常
const mount = (...children) => {
  const scene = new THREE.Scene(), root = createRoot(scene);
  root.render(h(PaperStage, { sound: false }, ...children));
  const run = (seconds) => { for (let i = 0, n = Math.round(seconds * 60); i < n; i++) root.state.advance(1 / 60); };
  return { scene, root, run };
};

test('翻折的弹簧：立起来过冲一点、一秒多停稳，合上落回 0', () => {
  const s = new FlapSpring({ size: 0.4 });
  s.set(1);
  let max = 0, t = 0;
  while (!s.atRest && t < 5) { max = Math.max(max, s.step(1 / 60)); t += 1 / 60; }
  assert.ok(max > 1.05 && max < 1.2, `过冲 ${max}`);
  assert.ok(t < 1.5, `停稳用了 ${t} 秒`);
  assert.equal(s.p, 1);
  s.set(0);
  for (t = 0; !s.atRest && t < 5; t += 1 / 60) s.step(1 / 60);
  assert.equal(s.p, 0);
  assert.ok(t < 2);
});

test('风：幅度有限，同一时刻同一地点是同一个值', () => {
  const a = windSway(3.2, 4, -7, { amp: 1.6 });
  assert.equal(a, windSway(3.2, 4, -7, { amp: 1.6 }));
  for (let t = 0; t < 20; t += 0.37) assert.ok(Math.abs(windSway(t, 4, -7, { amp: 1.6 })) < 0.2);
});

test('clipHalf：沿中线切开，留一边', () => {
  const rect = shape.rect(2, 3);
  assert.deepEqual(clipHalf(rect, 1), [[0, 0], [1, 0], [1, 3], [0, 3]]);
  assert.deepEqual(clipHalf(rect, -1), [[-1, 0], [0, 0], [0, 3], [-1, 3]]);
});

test('lensFor：16:9 是基准，窄画面裁两边，竖画面把镜头立起来', () => {
  assert.deepEqual(lensFor(26, 16 / 9), { fovY: 26, wide: 1, tall: 1, lat: 1, mag: 1 });
  const narrow = lensFor(26, 4 / 3);
  near(narrow.fovY, 26); near(narrow.wide, 0.75);
  const portrait = lensFor(26, 9 / 16);
  assert.ok(portrait.fovY > 26 && portrait.tall > 1 && portrait.mag > 1);
});

test('纸模的组件要放在台子里', () => {
  const root = createRoot(new THREE.Scene());
  assert.throws(() => { root.render(h(Popup, null)); root.state.advance(0); }, /PaperStage/);
});

test('折页：出场时平躺，open 之后立起来；里面的东西用 useFold 跟着', async () => {
  const seen = [];
  const Follower = () => { useFold((p) => seen.push(p)); return null; };
  const view = (open) => h(Popup, { name: 'pop', x: 3, z: -2, yaw: 0, open, rest: 0.05 }, h(Card, { outline: shape.rect(2, 3), name: 'card' }), h(Follower));
  const { scene, root, run } = mount(view(false));
  const pop = scene.getObjectByName('pop'), pivot = pop.children[0];
  near(pop.position.x, 3); near(pop.position.z, -2);
  run(0.5);
  near(pivot.rotation.x, FLAT);
  assert.equal(seen.at(-1), 0);
  assert.ok(scene.getObjectByName('card').isMesh);

  root.render(h(PaperStage, { sound: false }, view(true)));
  await tick();
  run(0.1);
  assert.ok(pivot.rotation.x > FLAT + 0.05, '已经开始立了');
  run(3);
  near(pivot.rotation.x, 0.05); // 立好以后往后仰 rest 这么多
  assert.equal(seen.at(-1), 1);
  assert.ok(Math.max(...seen) > 1, '过冲的时候 p 略大于 1');
});

test('折页：delay 之后才动；hide 的躺平以后藏起来', async () => {
  const view = (open) => h(Popup, { name: 'pop', yaw: 0, open, delay: 0.5, hide: true }, h(Card, { outline: shape.rect(1, 2) }));
  const { scene, root, run } = mount(view(false));
  const pop = scene.getObjectByName('pop'), pivot = pop.children[0];
  run(0.2);
  assert.equal(pop.visible, false);
  root.render(h(PaperStage, { sound: false }, view(true)));
  await tick();
  run(0.3);
  near(pivot.rotation.x, FLAT);
  assert.equal(pop.visible, true, '等着立起来的时候已经看得见（平躺着）');
  run(3);
  near(pivot.rotation.x, 0);
  root.render(h(PaperStage, { sound: false }, h(Popup, { name: 'pop', yaw: 0, open: false, hide: true }, h(Card, { outline: shape.rect(1, 2) }))));
  await tick();
  run(4);
  assert.equal(pop.visible, false);
});

test('不给 yaw 的折页朝着镜头', () => {
  const { scene, run } = mount(
    h(PaperCamera, { target: [0, 0, 0], dist: 50, pitch: 45, drift: false }),
    h(Popup, { name: 'left', x: -10, z: 0 }, h(Card, { outline: shape.rect(1, 2) })),
    h(Popup, { name: 'mid', x: 0, z: 0, turn: 0.2 }, h(Card, { outline: shape.rect(1, 2) })));
  run(0.1);
  const z = 50 * Math.cos(Math.PI / 4);
  near(scene.getObjectByName('left').rotation.y, Math.atan2(10, z));
  near(scene.getObjectByName('mid').rotation.y, 0.2);
});

test('十字插和小屋跟着折页张开', () => {
  const { scene, run } = mount(
    h(Popup, { yaw: 0 }, h(Cross, { name: 'cross', outline: shape.rect(2, 4) })),
    h(Popup, { yaw: 0, x: 8 }, h(BoxFold, { name: 'house', w: 6, d: 4, wallH: 3, roofH: 2 }, h('group', { name: 'on-ridge' }))));
  const cross = scene.getObjectByName('cross'), house = scene.getObjectByName('house');
  const [, front, behind] = cross.children, [, right, left, roof] = house.children;
  run(0.02);
  near(front.rotation.y, 0, 0.02); // 合着的时候两个半张贴在主卡上
  near(right.rotation.y, Math.PI, 0.02); // 山墙贴在正墙背面
  run(4);
  near(front.rotation.y, -Math.PI / 2); near(behind.rotation.y, -Math.PI / 2);
  near(right.rotation.y, Math.PI / 2); near(left.rotation.y, -Math.PI / 2);
  near(roof.rotation.x, -(Math.PI / 2 - Math.atan2(2, 2)));
  const up = new THREE.Vector3(0, 1, 0).transformDirection(scene.getObjectByName('on-ridge').matrixWorld);
  near(up.y, 1, 0.01); // 屋脊上的东西是直的
});

test('机位、光、地面：没有渲染器也摆得起来', () => {
  const { scene, root, run } = mount(h(PaperCamera, { pitch: 47, dist: 66, target: [0, 1.5, -0.5], drift: false }), h(PaperLights), h(Ground));
  run(0.1);
  const cam = root.state.camera;
  near(cam.position.distanceTo(new THREE.Vector3(0, 1.5, -0.5)), 66, 0.01);
  near(cam.position.y - 1.5, 66 * Math.sin(47 * Math.PI / 180), 0.01);
  const lights = [];
  scene.traverse((o) => { if (o.isLight) lights.push(o); });
  assert.equal(lights.length, 3);
  const key = lights.find((l) => l.castShadow);
  assert.equal(key.shadow.camera.right, 50);
  assert.equal(key.shadow.mapSize.x, 4096);
});

test('流程工坊的院子：停靠点沿路一个比一个远', () => {
  for (let n = 1; n <= 8; n++) {
    const plan = planYard(n), stops = [plan.depot, ...plan.stops];
    assert.equal(plan.spots.length, n);
    assert.ok(stops.every((s, i) => !i || s > stops[i - 1]), `${n} 站`);
    assert.equal(plan.stopAt(-1), plan.depot);
    assert.equal(plan.stopAt(99), plan.stops.at(-1));
    const p = plan.at(plan.stops[0]);
    near(Math.hypot(p.tx, p.tz), 1); // 前进方向是单位长
  }
  assert.throws(() => planYard(0));
  assert.throws(() => planYard(9));
});

// 用户定的标准：做出来的组件除了依赖库没有别的耦合
const imports = (file) => [...readFileSync(file, 'utf8').matchAll(/^(?:import|export)\b[^'"]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);

test('qi3d/paper 只依赖 three 和 qi3d 自己', () => {
  const dir = new URL('../src/paper/', import.meta.url);
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    for (const spec of imports(new URL(name, dir))) {
      assert.ok(spec === 'three' || /^\.\/[\w-]+\.js$/.test(spec) || /^\.\.\/(element|hooks|reconciler|kit\/stage)\.js$/.test(spec), `${name} 引了 ${spec}`);
    }
  }
});
