// qi3d/clay：黏土。手揉出来的团、压出来的板、搓出来的条，带指纹和手痕，一格一格地动。
//   <StopMotion fps={12}><Ball size={1.2} color="#e2574c" /><Roll path={[[0, 0, 0], [0, 1, 0]]} radius={0.2} /></StopMotion>
export { Ball, Roll, Slab, StopMotion, usePoke, useStop } from './clay.ts';
export type { ClayProps, Stop } from './clay.ts';
export { ballGeometry, rollGeometry, slabGeometry } from './geometry.ts';
export type { Vec3 } from './geometry.ts';
export { clayMaterial } from './material.ts';
