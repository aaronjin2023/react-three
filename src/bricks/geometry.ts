// 积木的形：一块 = 一个倒了圆角的盒子 + 顶上一排凸点。单位是相邻两颗凸点的间距（真东西是 8 毫米）。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 一层薄板的高；一块砖高 3 层 */
export const PLATE = 0.4;
const STUD_R = 0.3, STUD_H = 0.21;
// 每边缩一点，块和块之间才有那道缝；棱倒一点圆角才接得住高光。少了这两样，拼起来就是一整坨
const GAP = 0.0125, BEVEL = 0.03;

const made = new Map<string, THREE.BufferGeometry>();
let stud: THREE.BufferGeometry | null = null;

/**
 * 一块积木的几何：占 w × d 颗凸点，高 layers 层薄板，原点在底面正中。同一种形只建一次，大家共用。
 * studs={false} 是光面的（没有凸点）。
 * shortcut: 底下是实心的，没有空腔和管子（从上往下看不见）；要把块翻过来看时再补。
 */
export function brickGeometry(w: number, d: number, layers = 3, studs = true): THREE.BufferGeometry {
  const key = `${w}x${d}x${layers}${studs ? '' : ' flat'}`;
  const ready = made.get(key);
  if (ready) return ready;
  const h = layers * PLATE;
  const parts: THREE.BufferGeometry[] = [new RoundedBoxGeometry(w - 2 * GAP, h, d - 2 * GAP, 2, BEVEL).translate(0, h / 2, 0)];
  if (studs) {
    // 凸点的顶边也倒一点角：一排小高光是积木最认得出来的地方
    stud ??= new THREE.LatheGeometry(
      [[STUD_R, 0], [STUD_R, STUD_H - BEVEL], [STUD_R - BEVEL, STUD_H], [0, STUD_H]].map(([x, y]) => new THREE.Vector2(x, y)), 20,
    ).toNonIndexed();
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) parts.push(stud.clone().translate(i - (w - 1) / 2, h, j - (d - 1) / 2));
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  made.set(key, geometry);
  return geometry;
}
