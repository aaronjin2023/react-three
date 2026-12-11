import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRoot, flush, h } from '../src/index.ts';
import { Bricks, PLATE, brickGeometry } from '../src/bricks/index.ts';

const mount = (el) => {
  const scene = new THREE.Scene();
  const root = createRoot(scene);
  root.render(el);
  return { scene, root };
};
const at = (mesh, i) => { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); return m.elements; };

test('块形：外框、凸点的位置，面都朝外；同一种形只建一次', () => {
  const g = brickGeometry(2, 4);
  assert.equal(brickGeometry(2, 4), g);
  assert.notEqual(brickGeometry(4, 2), g);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  assert.ok(Math.abs(max.x - min.x - 1.975) < 1e-6 && Math.abs(max.z - min.z - 3.975) < 1e-6, '每边缩一点，留出缝');
  assert.ok(Math.abs(min.y) < 1e-6 && Math.abs(max.y - (3 * PLATE + 0.21)) < 1e-6, '底在 0，顶是凸点的顶');
  const flat = brickGeometry(2, 2, 1, false);
  flat.computeBoundingBox();
  assert.ok(Math.abs(flat.boundingBox.max.y - PLATE) < 1e-6, '光面板没有凸点');

  // 每个三角形的绕向和它的法线同向（朝外），不然一半的面是黑的
  const p = g.attributes.position, n = g.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), face = new THREE.Vector3(), normal = new THREE.Vector3();
  let studTop = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    face.subVectors(b, a).cross(c.sub(a));
    if (face.lengthSq() < 1e-12) continue; // 旋转体中心那一圈有退化的三角形
    normal.fromBufferAttribute(n, i).add(new THREE.Vector3().fromBufferAttribute(n, i + 1)).add(new THREE.Vector3().fromBufferAttribute(n, i + 2));
    assert.ok(face.dot(normal) > 0, `第 ${i / 3} 个三角形朝里`);
    if (a.y > 3 * PLATE + 0.2 && face.y > 0) studTop++;
  }
  assert.ok(studTop >= 8 * 20, '八颗凸点的顶面都在');
});

test('Bricks：按形分组，位置按格子和层算；不给 built 就全部摆好', () => {
  const bricks = [
    { size: [2, 4], at: [0, 0, 0], color: 'red' },
    { size: [2, 4], at: [0, 3, 0], color: 'blue' },
    { size: [4, 2], at: [2, 0, 0], color: 'red' },
    { size: [2, 2], at: [-2, 1, -2], color: 'white', kind: 'tile' },
  ];
  const { scene } = mount(h(Bricks, { bricks }));
  const meshes = scene.children.filter((o) => o.isInstancedMesh);
  assert.deepEqual(meshes.map((m) => m.count), [2, 1, 1]);
  assert.equal(meshes[0].geometry, brickGeometry(2, 4));
  assert.equal(meshes[0].material, meshes[1].material, '同一份塑料材质');
  assert.deepEqual([...at(meshes[0], 1)].slice(12, 15).map((v) => +v.toFixed(4)), [0.5, 1.2, 1.5]);
  assert.deepEqual([...at(meshes[2], 0)].slice(12, 15).map((v) => +v.toFixed(4)), [-1.5, 0.4, -1.5]);
  const color = new THREE.Color();
  assert.equal(meshes[0].getColorAt(1, color).getHexString(), '0000ff');
});

test('Bricks：built 变多，新的一块接一块落下来；变少，多的直接拿走', () => {
  const bricks = [0, 1, 2, 3].map((i) => ({ size: [1, 1], at: [i, 0, 0], color: 'red' }));
  const placed = [];
  const view = (built) => h(Bricks, { bricks, built, interval: 0.1, fall: 0.2, drop: 5, onPlace: (b) => placed.push(b.at[0]) });
  const { scene, root } = mount(view(1));
  const mesh = scene.children.find((o) => o.isInstancedMesh);
  const y = (i) => at(mesh, i)[13], gone = (i) => at(mesh, i)[0] === 0;
  const frame = (dt) => { root.state.advance(dt); flush(); };
  assert.ok(!gone(0) && gone(1) && gone(2) && gone(3), '挂载时只有第一块，摆好的');
  assert.deepEqual(placed, [], '挂载时就在的不报');

  root.render(view(3));
  frame(0.05); // 第 1 块落了 0.05 秒，第 2 块还没出发（隔 0.1 秒）
  assert.ok(y(1) > 0 && y(1) < 5 && gone(2));
  frame(0.1); // 第 1 块 0.15 秒，第 2 块 0.05 秒
  assert.ok(y(1) > 0 && y(2) > y(1), '后出发的还在高处');
  assert.deepEqual(placed, []);
  frame(0.1); // 第 1 块到位
  assert.equal(y(1), 0);
  assert.deepEqual(placed, [1]);
  frame(0.1);
  assert.equal(y(2), 0);
  assert.deepEqual(placed, [1, 2]);
  assert.ok(gone(3), '第 3 块没让搭');

  const before = [...mesh.instanceMatrix.array];
  frame(0.5); frame(0.5); // 都落定了：再走帧也不动
  assert.deepEqual([...mesh.instanceMatrix.array], before);

  root.render(view(1));
  flush();
  assert.ok(!gone(0) && gone(1) && gone(2));
  root.render(view(2));
  frame(0.3);
  assert.equal(y(1), 0);
  assert.deepEqual(placed, [1, 2, 1], '拿走再搭，照样报');
});

test('Bricks：不给 onPlace 也照样搭完、停下', () => {
  const bricks = [0, 1, 2].map((i) => ({ size: [1, 1], at: [i, 0, 0], color: 'red' }));
  const { scene, root } = mount(h(Bricks, { bricks, built: 0, interval: 0.1, fall: 0.2 }));
  root.render(h(Bricks, { bricks, built: 3, interval: 0.1, fall: 0.2 }));
  for (let i = 0; i < 10; i++) { root.state.advance(0.1); flush(); }
  const mesh = scene.children.find((o) => o.isInstancedMesh);
  assert.deepEqual([0, 1, 2].map((i) => at(mesh, i)[13]), [0, 0, 0]);
});

test('示例 11 的图纸搭得起来：不出底板，没有两块占同一格，每一块底下都有东西托着', async () => {
  const { BASE, MODEL } = await import('../examples/11-bricks/model.ts');
  const layers = { brick: 3, plate: 1, tile: 1 };
  const taken = new Map();
  const cells = ({ size: [w, d], at: [x, y, z], kind = 'brick' }) => {
    const out = [];
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) for (let k = 0; k < layers[kind]; k++) out.push([x + i, y + k, z + j]);
    return out;
  };
  const [{ size: [bw, bd], at: [bx, , bz] }] = BASE;
  MODEL.forEach((brick, i) => {
    const mine = cells(brick);
    for (const [x, , z] of mine) assert.ok(x >= bx && x < bx + bw && z >= bz && z < bz + bd, `第 ${i} 块出了底板`);
    // 按搭的顺序查：轮到它的时候，底下得已经有东西
    const held = brick.at[1] === 0 || mine.some(([x, y, z]) => y === brick.at[1] && taken.has(`${x},${y - 1},${z}`));
    assert.ok(held, `第 ${i} 块（${JSON.stringify(brick)}）悬空`);
    for (const c of mine) {
      assert.equal(taken.get(String(c)), undefined, `第 ${i} 块和第 ${taken.get(String(c))} 块都占了 ${c}`);
      taken.set(String(c), i);
    }
  });
  assert.ok(MODEL.length > 100);
});
