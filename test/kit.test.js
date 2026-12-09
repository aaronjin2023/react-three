import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import * as esbuild from 'esbuild';
import * as THREE from 'three';
import { createRoot, h, useState } from '../src/index.ts';
import { Box, Camera, Float, Instances, Motion, Sphere, Spin, Studio, useHover } from '../src/kit/index.ts';

const mount = (el) => {
  const scene = new THREE.Scene();
  const root = createRoot(scene);
  root.render(el);
  return { scene, root };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

test('形体：材质属性和网格属性各归各位', () => {
  const { scene } = mount(h(Box, { color: 'red', roughness: 0.1, position: [0, 1, 0], args: [2, 1, 1], name: 'b' }));
  const m = scene.children[0];
  assert.equal(m.name, 'b');
  assert.equal(m.position.y, 1);
  assert.equal(m.geometry.parameters.width, 2);
  assert.equal(m.material.color.getHexString(), 'ff0000');
  assert.equal(m.material.roughness, 0.1);
  assert.ok(m.castShadow && m.receiveShadow);
});

test('形体：material 可以是元素，也可以是现成实例', () => {
  const inst = new THREE.MeshNormalMaterial();
  const { scene } = mount([
    h(Sphere, { material: h('meshPhysicalMaterial', { clearcoat: 1 }) }),
    h(Sphere, { material: inst }),
  ]);
  assert.equal(scene.children[0].material.clearcoat, 1);
  assert.equal(scene.children[1].material, inst);
});

test('Studio：灯、地面、背景、雾；卸载后复原', () => {
  const { scene, root } = mount(h(Studio, { background: '#101010', fog: [5, 30] }, h(Box)));
  assert.equal(scene.children.filter((c) => c.isLight).length, 3);
  assert.ok(scene.children.some((c) => c.isDirectionalLight && c.castShadow && c.shadow.mapSize.x === 2048));
  assert.equal(scene.background.getHexString(), '101010');
  assert.equal(scene.fog.near, 5);
  assert.equal(scene.children.filter((c) => c.isMesh).length, 2);
  root.render(null);
  assert.equal(scene.background, null);
  assert.equal(scene.fog, null);
  assert.equal(scene.children.length, 0);
});

test('Camera：接管默认相机，卸载后还回去', async () => {
  const { root } = mount(h(Camera, { position: [0, 5, 5], lookAt: [0, 0, 0], fov: 30 }));
  const original = root.state.camera;
  await tick();
  // 上面 original 取得晚了：副作用在 render 里已同步跑完
  assert.equal(original.fov, 30);
  assert.ok(original.rotation.x < -0.7);
  root.render(null);
  assert.notEqual(root.state.camera, original);
  assert.equal(root.state.camera.fov, 50);
});

test('Motion：朝目标平滑趋近并最终到达；initial 指定起点', () => {
  let set;
  function App() {
    const [up, setUp] = useState(false);
    set = setUp;
    return h(Motion, { position: up ? [0, 2, 0] : [0, 0, 0], scale: 1, initial: { scale: 0 } }, h(Box));
  }
  const { scene, root } = mount(h(App));
  const g = scene.children[0];
  assert.equal(g.scale.x, 0);
  root.state.advance(0.05);
  assert.ok(g.scale.x > 0 && g.scale.x < 1);
  for (let i = 0; i < 200; i++) root.state.advance(0.05);
  assert.equal(g.scale.x, 1);
  set(true);
  return tick().then(() => {
    root.state.advance(0.05);
    assert.ok(g.position.y > 0 && g.position.y < 2);
    for (let i = 0; i < 200; i++) root.state.advance(0.05);
    assert.equal(g.position.y, 2);
  });
});

test('Float / Spin 每帧在动', () => {
  const { scene, root } = mount([h(Float, null, h(Box)), h(Spin, { speed: 2 }, h(Box))]);
  root.state.advance(0.5);
  assert.notEqual(scene.children[0].children[0].position.y, 0);
  assert.equal(scene.children[1].children[0].rotation.y, 1);
});

test('Instances：矩阵、颜色、数量，点击能拿到 instanceId', () => {
  let picked = -1;
  const items = [{ position: [-2, 0, 0], color: 'red' }, { position: [0, 0, 0], scale: 0.5 }, { position: [2, 0, 0] }];
  const view = (list) => h(Instances, { items: list, onClick: (e) => { picked = e.instanceId; } }, h('boxGeometry'), h('meshBasicMaterial'));
  const { scene, root } = mount(view(items));
  const mesh = scene.children[0];
  assert.equal(mesh.count, 3);
  const m = new THREE.Matrix4();
  mesh.getMatrixAt(0, m);
  assert.equal(m.elements[12], -2);
  const c = new THREE.Color();
  mesh.getColorAt(0, c);
  assert.equal(c.getHexString(), 'ff0000');
  root.state.advance(0);
  root.state.camera.updateMatrixWorld();
  root.state.events.fire('click', 0, 0);
  assert.equal(picked, 1);
  root.render(view(items.slice(0, 2)));
  assert.equal(scene.children[0], mesh); // 容量够，不重建
  assert.equal(mesh.count, 2);
});

test('useHover：进出切换状态', async () => {
  function Hot() {
    const [hovered, bind] = useHover();
    return h(Box, { ...bind, name: hovered ? 'hot' : 'cold' });
  }
  const { scene, root } = mount(h(Hot));
  root.state.advance(0);
  root.state.camera.updateMatrixWorld();
  root.state.events.fire('pointermove', 0, 0);
  await tick();
  assert.equal(scene.children[0].name, 'hot');
  root.state.events.fire('pointerleave', 0, 0);
  await tick();
  assert.equal(scene.children[0].name, 'cold');
});

test('JSX：自动运行时编译出来的代码能跑', async () => {
  const src = `
    import { createRoot, useState } from 'qi3d';
    import { Box } from 'qi3d/kit';
    export function run(scene) {
      const App = ({ n }) => <group name="g">{Array.from({ length: n }, (_, i) => <Box key={i} position-x={i} />)}<></></group>;
      createRoot(scene).render(<App n={3} />);
    }`;
  const out = await esbuild.build({
    stdin: { contents: src, loader: 'jsx', resolveDir: new URL('.', import.meta.url).pathname },
    bundle: true, write: false, format: 'esm', jsx: 'automatic', jsxImportSource: 'qi3d',
    alias: { qi3d: new URL('../src', import.meta.url).pathname }, external: ['three', 'three/*'], logLevel: 'silent',
  });
  // 写成项目内的文件再 import，裸模块名 three 才解析得到
  const file = new URL('./.jsx-bundle.tmp.mjs', import.meta.url);
  writeFileSync(file, out.outputFiles[0].text);
  const scene = new THREE.Scene();
  try {
    (await import(file.href)).run(scene);
  } finally {
    rmSync(file);
  }
  assert.deepEqual(scene.children[0].children.map((c) => c.position.x), [0, 1, 2]);
});

test('Instances：只重写换了对象的那几项；增减、扩容、旋转、颜色都对得上 three 自己算的', () => {
  const at = (mesh, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return m.elements; };
  const view = (list) => h(Instances, { items: list }, h('boxGeometry'), h('meshBasicMaterial'));
  const a = { position: [1, 2, 3], scale: [1, 2, 3] }, b = { position: [4, 0, 0], rotation: [0.3, 0.6, 0.9], scale: 2, color: '#336699' }, c = {};
  const { scene, root } = mount(view([a, b, c]));
  const mesh = scene.children[0];
  // 对照：three 自己用位置、旋转、缩放合出来的矩阵
  const want = (it) => {
    const o = new THREE.Object3D();
    o.position.fromArray(it.position ?? [0, 0, 0]); o.rotation.fromArray(it.rotation ?? [0, 0, 0]);
    typeof (it.scale ?? 1) === 'number' ? o.scale.setScalar(it.scale ?? 1) : o.scale.fromArray(it.scale);
    o.updateMatrix();
    return [...new Float32Array(o.matrix.elements)];
  };
  assert.deepEqual([...at(mesh, 0)], want(a));
  assert.deepEqual([...at(mesh, 1)], want(b));
  assert.deepEqual([...at(mesh, 2)], want(c));
  const tint = new THREE.Color();
  assert.equal(mesh.getColorAt(1, tint).getHexString(), '336699');
  assert.equal(mesh.getColorAt(2, tint).getHexString(), 'ffffff');

  // 原地改不算；换一个新对象才重写，而且只动那一项
  a.position[0] = 50;
  const b2 = { position: [9, 9, 9] };
  mesh.setMatrixAt(2, new THREE.Matrix4().makeTranslation(7, 7, 7)); // 做个记号：第 2 项没换对象，不该被重写
  root.render(view([a, b2, c]));
  assert.equal(at(mesh, 0)[12], 1);
  assert.deepEqual([...at(mesh, 1)], want(b2));
  assert.equal(mesh.getColorAt(1, tint).getHexString(), 'ffffff', '新对象没写颜色：回到白色');
  assert.equal(at(mesh, 2)[12], 7);

  // 包围球要罩得住每一个实例
  const covers = () => {
    const g = mesh.geometry.boundingSphere;
    for (let i = 0; i < mesh.count; i++) {
      const s = g.clone().applyMatrix4(new THREE.Matrix4().fromArray(at(mesh, i)));
      assert.ok(mesh.boundingSphere.center.distanceTo(s.center) + s.radius <= mesh.boundingSphere.radius + 1e-4, `第 ${i} 个在包围球外`);
    }
  };
  covers();
  root.render(view([a, b2, c, { position: [-30, 0, 0], scale: 4 }]));
  assert.equal(mesh.count, 4);
  covers();
  root.render(view([a]));
  assert.equal(mesh.count, 1);

  // 超过容量：网格重建，全部重写
  const many = Array.from({ length: 40 }, (_, i) => ({ position: [i, 0, 0], rotation: i % 2 ? [0, i, 0] : undefined }));
  root.render(view(many));
  const grown = scene.children[0];
  assert.notEqual(grown, mesh);
  assert.equal(grown.count, 40);
  assert.deepEqual([...at(grown, 39)], want(many[39]));
  assert.deepEqual([...at(grown, 38)], want(many[38]));
  root.render(view([]));
  assert.equal(scene.children[0].count, 0);
});
