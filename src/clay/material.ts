// 黏土的面：哑光、带一层绒绒的边光，凑近了有指纹和细坑，颜色揉得不太匀。
import * as THREE from 'three';
import { rng } from '../paper/print.ts';

/** 指纹贴在哪：所有黏土材质共用。<StopMotion boil> 每一格挪它一下，指纹就"沸腾"起来 */
export const SHIFT = { value: new THREE.Vector3() };
const MAP: { value: THREE.Texture | null } = { value: null };

const SIZE = 512;
/** 一张能无缝平铺的图。红：表面的高低（指纹、划痕、细坑）；绿：颜色的深浅（没揉匀的地方）。画不了（没有画布）就是一张平的 */
function prints(): THREE.Texture {
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas'), ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1);
  canvas.width = canvas.height = SIZE;
  const random = rng(20261210);
  // 每样东西在九宫格里各画一遍，出了边的那部分从对面接上
  const tiled = (draw: () => void) => {
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) { ctx.save(); ctx.translate(dx, dy); draw(); ctx.restore(); }
  };
  ctx.fillStyle = 'rgb(128,0,0)';
  ctx.fillRect(0, 0, SIZE, SIZE);
  // 指纹：一圈套一圈的椭圆，圆心一路偏过去就成了"箕"，不偏就是"斗"
  for (let n = 0; n < 16; n++) {
    const x = random() * SIZE, y = random() * SIZE, turn = random() * Math.PI, drift = (random() - 0.5) * 2.4, gap = 3.4 + random() * 1.2, squeeze = 0.62 + random() * 0.25, rings = 8 + Math.floor(random() * 5);
    // 手指很少整个按实：只留下一段弧
    const from = random() * Math.PI * 2, to = from + Math.PI * (1.05 + random() * 0.95);
    tiled(() => {
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.lineWidth = gap * 0.5;
      for (let i = 1; i <= rings; i++) {
        ctx.strokeStyle = `rgba(255,0,0,${0.75 * (1 - (i / (rings + 1)) ** 2)})`;
        ctx.beginPath();
        ctx.ellipse(0, drift * i, i * gap * squeeze, i * gap, 0, from, to);
        ctx.stroke();
      }
    });
  }
  // 划痕：指甲和工具带过去的
  for (let n = 0; n < 10; n++) {
    const x = random() * SIZE, y = random() * SIZE, a = random() * Math.PI * 2, len = 30 + random() * 90, bend = (random() - 0.5) * 40;
    tiled(() => {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1 + random();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + Math.cos(a) * len * 0.5 - Math.sin(a) * bend, y + Math.sin(a) * len * 0.5 + Math.cos(a) * bend, x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    });
  }
  // 细坑和颗粒
  for (let n = 0; n < 9000; n++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(255,0,0,0.16)';
    ctx.fillRect(random() * SIZE, random() * SIZE, 1 + random() * 1.5, 1 + random() * 1.5);
  }
  // 没揉匀的颜色：只加在绿色那一路上，不碰上面画的高低
  ctx.globalCompositeOperation = 'lighter';
  for (let n = 0; n < 26; n++) {
    const x = random() * SIZE, y = random() * SIZE, r = 40 + random() * 90, glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `rgba(0,${Math.round(60 + random() * 90)},0,1)`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    tiled(() => { ctx.fillStyle = glow; ctx.fillRect(x - r, y - r, r * 2, r * 2); });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

// 三个方向各贴一遍，按面的朝向混起来：什么形状都不用展 UV，也没有接缝
const PARS = /* glsl */ `
uniform sampler2D uClayMap;
uniform vec3 uClayShift;
varying vec3 vClayP;
varying vec3 vClayN;
vec2 clayTex(vec3 p, vec3 w) {
  return texture2D(uClayMap, p.yz).rg * w.x + texture2D(uClayMap, p.zx).rg * w.y + texture2D(uClayMap, p.xy).rg * w.z;
}`;
// 一张图铺 4 个单位宽：一个指纹大约半个单位。高低按真实尺寸算坡度，拉近拉远凹凸都一样深
const BUMP = /* glsl */ `
{
  vec3 clayQ = vClayP * 0.25 + uClayShift;
  float clayH = clayTex(clayQ, clayW).r;
  vec2 claySlope = vec2(clayTex(clayQ + dFdx(clayQ), clayW).r - clayH, clayTex(clayQ + dFdy(clayQ), clayW).r - clayH) * 0.009;
  vec3 clayX = dFdx(-vViewPosition), clayY = dFdy(-vViewPosition);
  vec3 clayR1 = cross(clayY, normal), clayR2 = cross(normal, clayX);
  float clayDet = dot(clayX, clayR1) * faceDirection;
  normal = normalize(abs(clayDet) * normal - sign(clayDet) * (claySlope.x * clayR1 + claySlope.y * clayR2));
}`;

const made = new Map<string, THREE.MeshPhysicalMaterial>();
const WHITE = new THREE.Color('#ffffff');

/** 一种颜色的黏土。同一种颜色只建一次，大家共用 */
export function clayMaterial(color: THREE.ColorRepresentation): THREE.MeshPhysicalMaterial {
  const base = new THREE.Color(color), key = base.getHexString();
  const ready = made.get(key);
  if (ready) return ready;
  const material = new THREE.MeshPhysicalMaterial({
    color: base, roughness: 0.7, specularIntensity: 0.55,
    sheen: 0.7, sheenRoughness: 0.55, sheenColor: base.clone().lerp(WHITE, 0.45), // 绒绒的那圈边光：黏土不反光，但逆着光边上会亮
  });
  material.onBeforeCompile = (shader) => {
    MAP.value ??= prints();
    shader.uniforms.uClayMap = MAP;
    shader.uniforms.uClayShift = SHIFT;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 clay;\nvarying vec3 vClayP;\nvarying vec3 vClayN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClayP = clay;\nvClayN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 clayW = pow(abs(normalize(vClayN)), vec3(4.0));
clayW /= clayW.x + clayW.y + clayW.z;
diffuseColor.rgb *= 0.88 + 0.3 * clayTex(vClayP * 0.11, clayW).g;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${BUMP}`);
  };
  material.customProgramCacheKey = () => 'qi3d-clay';
  made.set(key, material);
  return material;
}
