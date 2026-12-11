// qi3d/bricks：拼插积木。顶上有凸点、按格子对齐的塑料块，照一份数据一块块落下来搭成东西。
//   <Bricks bricks={[{ size: [2, 4], at: [0, 0, 0], color: '#c8382c' }, …]} built={n} />
// 只做通用的凸点积木：不带任何品牌的字标、人仔和套装。
export { Bricks } from './bricks.ts';
export type { Brick, BricksProps } from './bricks.ts';
export { PLATE, brickGeometry } from './geometry.ts';
export { clack } from './sound.ts';
