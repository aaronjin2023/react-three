import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createRoot, flush, h } from '../src/index.ts';
import { Ball, Roll, Slab, StopMotion, ballGeometry, clayMaterial, rollGeometry, slabGeometry, usePoke, useStop } from '../src/clay/index.ts';

const mount = (el) => {
  const scene = new THREE.Scene();
  const root = createRoot(scene);
  root.render(el);
  return { scene, root };
};
const box = (g) => { g.computeBoundingBox(); return g.boundingBox; };
// 每个点的法线都朝外（相对 from 这个点），而且没有算坏的数
const outward = (g, from = () => new THREE.Vector3()) => {
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), m = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); m.fromBufferAttribute(n, i);
    assert.ok(Number.isFinite(v.x + v.y + v.z + m.x + m.y + m.z), `第 ${i} 个点算坏了`);
    assert.ok(m.dot(v.clone().sub(from(v))) > 0, `第 ${i} 个点的法线朝里`);
  }
};

test('团：大小对、法线朝外；同一个 seed 一模一样，换一个就不一样', () => {
  const g = ballGeometry([2, 1.2, 1.6], 3), b = box(g);
  for (const [axis, size] of [['x', 2], ['y', 1.2], ['z', 1.6]]) assert.ok(Math.abs(b.max[axis] - b.min[axis] - size) < 0.16, `${axis} 方向差太多`);
  outward(g);
  assert.ok(g.attributes.clay, '带着贴指纹用的坐标');
  assert.deepEqual([...ballGeometry([2, 1.2, 1.6], 3).attributes.position.array], [...g.attributes.position.array]);
  assert.notDeepEqual([...ballGeometry([2, 1.2, 1.6], 4).attributes.position.array], [...g.attributes.position.array]);
  const smooth = ballGeometry(1, 1, 0), p = smooth.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(v.fromBufferAttribute(p, i).length() - 0.5) < 1e-5, 'lumps=0 就是个正球');
});

test('板：面是平的、边是圆的，顶面有自己的点', () => {
  const g = slabGeometry([8, 0.6, 5], 2), b = box(g), p = g.attributes.position, n = g.attributes.normal;
  assert.ok(Math.abs(b.max.x - b.min.x - 8) < 0.1 && Math.abs(b.max.z - b.min.z - 5) < 0.1 && Math.abs(b.max.y - 0.3) < 0.06);
  outward(g);
  let top = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) < 3 && Math.abs(p.getZ(i)) < 1.6 && p.getY(i) > 0.2) { top++; assert.ok(n.getY(i) > 0.9, '顶面朝上'); }
  assert.ok(top > 200, `顶面中间只有 ${top} 个点`);
  const flat = box(slabGeometry([4, 1, 4], 1, 0, 0.2, 2));
  assert.ok(Math.abs(flat.max.y - 0.5) < 1e-5 && Math.abs(flat.max.x - 2) < 1e-4, 'round 比厚度的一半小：中间留一段直的侧面');
});

test('条：从尖到尖，一头粗一头细，弯的也搓得出来', () => {
  const g = rollGeometry([[0, 0, 0], [0, 3, 0]], [0.4, 0.1], 5, 0), b = box(g), p = g.attributes.position;
  assert.ok(Math.abs(b.min.y) < 1e-5 && Math.abs(b.max.y - 3) < 1e-5, '两头的尖就是 path 的两头');
  outward(g, (v) => new THREE.Vector3(0, THREE.MathUtils.clamp(v.y, 0.4, 2.9), 0));
  const wide = (y) => { let r = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < 0.1) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); return r; };
  assert.ok(Math.abs(wide(0.5) - 0.35) < 0.03 && Math.abs(wide(2.5) - 0.15) < 0.03, `粗细不对：${wide(0.5)} ${wide(2.5)}`);
  const bent = rollGeometry([[0, 0, 0], [1, 1, 0], [2, 1, 1], [2, 0, 2]], 0.2, 7), q = bent.attributes.position;
  for (let i = 0; i < q.count * 3; i++) assert.ok(Number.isFinite(q.array[i]) && Number.isFinite(bent.attributes.normal.array[i]));
  const curve = new THREE.CatmullRomCurve3([[0, 0, 0], [1, 1, 0], [2, 1, 1], [2, 0, 2]].map((c) => new THREE.Vector3(...c)));
  const spine = curve.getSpacedPoints(400), v = new THREE.Vector3();
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i);
    assert.ok(Math.min(...spine.map((s) => s.distanceTo(v))) < 0.27, '每个点都贴着芯，没有甩出去的');
  }
});

test('零件：组里一张网，同色共用材质；不在定格里不动', () => {
  const { scene } = mount([h(Ball, { key: 'a', size: 1, color: 'red', position: [1, 2, 3] }), h(Roll, { key: 'b', path: [[0, 0, 0], [0, 1, 0]], color: 'red' }), h(Slab, { key: 'c', size: [2, 0.4, 2], color: 'blue' })]);
  const [a, b, c] = scene.children.map((group) => group.children[0]);
  assert.deepEqual(scene.children[0].position.toArray(), [1, 2, 3]);
  assert.ok(a.isMesh && a.castShadow && a.geometry.attributes.clay);
  assert.equal(a.material, b.material);
  assert.equal(a.material, clayMaterial('#ff0000'));
  assert.notEqual(a.material, c.material);
  assert.deepEqual(a.scale.toArray(), [1, 1, 1]);
});

test('定格：按 fps 一格一格走；boil 时每格姿势差一点；捏一下压扁再弹回来', () => {
  const seen = [];
  let poke, squash;
  const Probe = () => { const stop = useStop(); seen.push([stop.frame, +stop.time.toFixed(3)]); [squash, poke] = usePoke(0.3); return null; };
  const view = (boil) => h(StopMotion, { fps: 10, boil }, h(Probe), h(Ball, { size: 1 }));
  const { scene, root } = mount(view(false));
  const frame = (dt) => { root.state.advance(dt); flush(); };
  const mesh = scene.children[0].children[0];
  frame(0.05);
  assert.deepEqual(seen.at(-1), [0, 0], '还没到下一格');
  frame(0.06);
  assert.deepEqual(seen.at(-1), [1, 0.1]);
  const renders = seen.length;
  frame(0.01); frame(0.01);
  assert.equal(seen.length, renders, '一格之内不重画');
  assert.deepEqual(mesh.scale.toArray(), [1, 1, 1]);

  root.render(view(true));
  frame(0.1);
  const first = mesh.scale.toArray();
  assert.ok(first.some((s) => s !== 1) && first.every((s) => Math.abs(s - 1) < 0.01));
  frame(0.1);
  assert.notDeepEqual(mesh.scale.toArray(), first);

  assert.deepEqual(squash, [1, 1, 1]);
  poke({ stopPropagation() {} });
  flush();
  assert.ok(Math.abs(squash[1] - 0.7) < 1e-9 && squash[0] > 1, '刚捏下去是扁的');
  assert.ok(Math.abs(squash[0] * squash[1] * squash[2] - 1) < 1e-9, '体积不变');
  for (let i = 0; i < 20; i++) frame(0.1);
  assert.deepEqual(squash, [1, 1, 1]);
});
