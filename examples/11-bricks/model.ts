// 小屋的图纸：一个数组，一项一块，顺序就是搭的顺序（从下往上）。
// 坐标：x、z 是第几颗凸点，y 是第几层薄板；一块砖高 3 层，所以第 c 皮砖在第 3c 层。
import type { Brick } from 'qi3d/bricks';

const WALL = '#f3efe4', STONE = '#9a9fa6', ROOF = '#c8382c', DOOR = '#2c6bd1', GLASS = '#8fd2f2', SOOT = '#3d4046';
const TRUNK = '#7b4b2a', LEAVES = ['#3e8f45', '#58a94f'], PATH = '#c9c8c2', PETALS = ['#e0453a', '#f2c230', '#f4f1ea'];

/** 底板：不算在"搭"里，一直在 */
export const BASE: Brick[] = [{ size: [24, 24], at: [-12, -1, -12], color: '#4f9d52', kind: 'plate' }];

// ---- 小屋：占 x -8..1、z -7..0，正面朝 +z ----
const X0 = -8, X1 = 1, Z0 = -7, Z1 = 0, COURSES = 5;

/** 墙上这一格是什么：门、窗，还是墙 */
function cell(x: number, z: number, course: number): string {
  if (z === Z1 && (x === -4 || x === -3) && course <= 3) return DOOR;
  const sill = course === 2 || course === 3;
  if (sill && z === Z1 && (x === -7 || x === -6 || x === -1 || x === 0)) return GLASS;
  if (sill && x === X1 && (z === -4 || z === -3)) return GLASS;
  return course === 0 ? STONE : WALL;
}

/** 一段墙：从 (x, z) 起沿 x 或 z 排 n 格。同色的连在一起，用 4、2、1 颗长的块从头铺过去 */
function run(x: number, z: number, n: number, along: 'x' | 'z', course: number): Brick[] {
  const out: Brick[] = [];
  const colorAt = (k: number) => (along === 'x' ? cell(x + k, z, course) : cell(x, z + k, course));
  for (let k = 0; k < n;) {
    const color = colorAt(k);
    let same = 1;
    while (k + same < n && colorAt(k + same) === color) same++;
    for (let left = same; left > 0;) {
      const len = left >= 4 ? 4 : left >= 2 ? 2 : 1;
      out.push({ size: along === 'x' ? [len, 1] : [1, len], at: along === 'x' ? [x + k, course * 3, z] : [x, course * 3, z + k], color });
      k += len;
      left -= len;
    }
  }
  return out;
}

/** 一皮墙：转角一皮归前后墙、一皮归两侧墙，上下两皮的缝就错开了 */
function course(c: number): Brick[] {
  const w = X1 - X0 + 1, d = Z1 - Z0 + 1;
  return c % 2 === 0
    ? [...run(X0, Z0, w, 'x', c), ...run(X0, Z0 + 1, d - 2, 'z', c), ...run(X1, Z0 + 1, d - 2, 'z', c), ...run(X0, Z1, w, 'x', c)]
    : [...run(X0 + 1, Z0, w - 2, 'x', c), ...run(X0, Z0, d, 'z', c), ...run(X1, Z0, d, 'z', c), ...run(X0 + 1, Z1, w - 2, 'x', c)];
}

/** 屋顶的第 k 皮：前后各一条两颗深的瓦，每高一皮往里收一颗；两头的山墙把中间堵上。第 4 皮两条并成屋脊 */
function roof(k: number): Brick[] {
  const y = (COURSES + k) * 3, back = Z0 - 1 + k, front = Z1 - k;
  // 瓦比墙两头各挑出一颗；隔一皮换一种排法，缝错开
  const strip = (z: number): Brick[] => (k % 2 === 0 ? [X0 - 1, X0 + 3, X0 + 7] : [X0 + 1, X0 + 5])
    .map((x): Brick => ({ size: [4, 2], at: [x, y, z], color: ROOF }))
    .concat(k % 2 === 0 ? [] : [X0 - 1, X1].map((x): Brick => ({ size: [2, 2], at: [x, y, z], color: ROOF })));
  if (back === front) return strip(back);
  const gable = front - back - 2; // 两条瓦之间空着的那一段
  return [
    ...strip(back),
    ...(gable > 0 ? [X0, X1].flatMap((x) => run(x, back + 2, gable, 'z', COURSES + k)) : []),
    ...strip(front),
  ];
}

const chimney: Brick[] = [
  { size: [2, 2], at: [X0 + 1, 30, -4], color: STONE },
  { size: [2, 2], at: [X0 + 1, 33, -4], color: STONE },
  { size: [2, 2], at: [X0 + 1, 36, -4], color: SOOT, kind: 'plate' },
];

// ---- 院子 ----
const path: Brick[] = [1, 3, 5, 7, 9].map((z) => ({ size: [2, 2], at: [-4, 0, z], color: PATH, kind: 'tile' }));

/** 一棵树：树干在 (x, z) 起的 2×2 上，树冠一层层压上去，隔层换个朝向 */
function tree(x: number, z: number): Brick[] {
  const leaf = (level: number, size: [number, number], dx: number, dz: number): Brick => ({ size, at: [x + dx, 9 + level * 3, z + dz], color: LEAVES[level % 2] });
  return [
    ...[0, 3, 6].map((y): Brick => ({ size: [2, 2], at: [x, y, z], color: TRUNK })),
    leaf(0, [4, 2], -1, -1), leaf(0, [4, 2], -1, 1),
    leaf(1, [4, 2], -2, -2), leaf(1, [2, 2], 2, -2), leaf(1, [2, 2], -2, 0), leaf(1, [4, 2], 0, 0), leaf(1, [4, 2], -2, 2), leaf(1, [2, 2], 2, 2),
    leaf(2, [2, 4], -2, -2), leaf(2, [2, 2], -2, 2), leaf(2, [2, 2], 0, -2), leaf(2, [2, 4], 0, 0), leaf(2, [2, 4], 2, -2), leaf(2, [2, 2], 2, 2),
    leaf(3, [2, 4], -1, -1), leaf(3, [2, 4], 1, -1),
    leaf(4, [2, 2], 0, 0),
  ];
}

const flowers: Brick[] = ([[-7, 3], [-6, 6], [-8, 8], [-1, 3], [0, 6], [3, 3], [5, 8], [8, 4], [9, 9]] as const).flatMap(([x, z], i): Brick[] => [
  { size: [1, 1], at: [x, 0, z], color: LEAVES[0], kind: 'plate' },
  { size: [1, 1], at: [x, 1, z], color: PETALS[i % 3], kind: 'plate' },
]);

const mailbox: Brick[] = [
  { size: [1, 1], at: [-1, 0, 9], color: WALL },
  { size: [1, 1], at: [-1, 3, 9], color: WALL },
  { size: [1, 2], at: [-1, 6, 8], color: ROOF },
];

export const MODEL: Brick[] = [
  ...path,
  ...Array.from({ length: COURSES }, (_, c) => course(c)).flat(),
  ...[0, 1, 2, 3, 4].flatMap(roof),
  ...chimney,
  ...tree(6, -5),
  ...flowers,
  ...mailbox,
];
