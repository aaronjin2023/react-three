// 纸的料：一张共用的纸纹，和一种哑光的纸面材质：明暗交界是软的，影子里透出环境的颜色而不是发黑，薄卡背光会透亮；
// 影子贴着纸面的地方是实的，离得越远越虚（PCSS）。
//
// 出处：着色器和数值来自 papercraft 技能 v0.7.0 的 paperkit-3d.js（作者 xikhar，MIT）。原作改的是 three 全局的着色器片段，
// 这里只改纸材质自己的着色器，同一个页面里别的材质不受影响；英文注释是原作者的。
import * as THREE from 'three';
import { normalMap as sheetNormal, paperSheet } from './print.ts';

/** 一张可以平铺的纸纹和它的法线图。unitsPerTile：一块纸纹盖多大一块纸（纤维在画面上得有几个像素宽才看得见） */
export function paperTextures({ color = '#f6efe2', seed = 7, size = 512, unitsPerTile = 6, normalStrength = 2.5, fibres = 1, mottle = 0.05, anisotropy = 1 } = {}) {
  const sheet = paperSheet({ size, color, seed, fibres, mottle });
  const tile = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    t.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
    return t;
  };
  return { sheet, map: tile(sheet, true), normalMap: tile(sheetNormal(sheet, normalStrength), false), unitsPerTile };
}

/**
 * 所有纸材质共用的光照参数（都是 uniform，运行时直接改 value）。<PaperLights> 会按属性写这里。
 * shortcut: 一个页面只有一套纸的光；要同时摆两套光不一样的纸模时，改成每个台子一份。
 */
export const PAPER_LIGHT = {
  wrap: { value: 0.3 },                                   // soft terminator: 0 = Lambert, 0.3 day, 0.42 night
  leak: { value: new THREE.Color('#a0602c') },            // what a shadow lets through, never black: the world's shadow colour
  trans: { value: 0.3 },                                  // back-lit glow of thin card
  transTint: { value: new THREE.Color('#ffb070') },       // warm by day; make it cool and weak at night
  // 软影：找遮挡的范围、半影随距离变宽的系数、最小半影（都按影子贴图的 uv 算）、一张纸的厚度。全 0 = 普通的硬影
  pcss: { value: new THREE.Vector4(0, 0, 0, 0) },
};

const LAMBERT_PAPER = /* glsl */`
varying vec3 vViewPosition;
uniform float uPaperWrap; uniform vec3 uPaperLeak; uniform float uPaperTrans; uniform vec3 uPaperTransTint;
float gPaperShadow = 1.0; float gPaperShadowT = 1.0;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float nl = dot( geometryNormal, directLight.direction );
  float front = saturate( ( nl + uPaperWrap ) / ( 1.0 + uPaperWrap ) );
  vec3 irradiance = front * directLight.color * mix( uPaperLeak, vec3( 1.0 ), gPaperShadow );
  float back = saturate( ( - nl + 0.1 ) / 1.1 );
  irradiance += back * uPaperTrans * uPaperTransTint * directLight.color * gPaperShadowT;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
  gPaperShadow = 1.0; gPaperShadowT = 1.0;
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

// crisp where a card meets the page, wider with the gap: the cue that separates stacked paper layers. Also records a
// "thick" lit fraction that ignores blockers within one sheet thickness, so a card never shadows its own back.
const PCSS = /* glsl */`
#define PAPERCRAFT_PCSS
uniform vec4 uPaperPcss;
#define OR_SEARCH_UV uPaperPcss.x
#define OR_PENUMBRA uPaperPcss.y
#define OR_MIN_UV uPaperPcss.z
#define OR_THICK uPaperPcss.w
float orLitT = 1.0;
float orIGN( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
vec2 orVogel( int i, int n, float phi ) { float r = sqrt( ( float( i ) + 0.5 ) / float( n ) ); float t = float( i ) * 2.39996323 + phi; return vec2( cos( t ), sin( t ) ) * r; }
float papercraftPCSS( sampler2D sm, vec2 uv, float zr ) {
  float phi = orIGN( gl_FragCoord.xy ) * 6.2831853;
  float blk = 0.0; float n = 0.0;
  for ( int i = 0; i < 16; i ++ ) {
    float d = textureLod( sm, uv + orVogel( i, 16, phi ) * OR_SEARCH_UV, 0.0 ).r;
    if ( d < zr ) { blk += d; n += 1.0; }
  }
  if ( n < 0.5 ) { orLitT = 1.0; return 1.0; }
  blk /= n;
  float rad = clamp( ( zr - blk ) * OR_PENUMBRA, OR_MIN_UV, OR_SEARCH_UV );
  float s = 0.0; float st = 0.0;
  for ( int i = 0; i < 24; i ++ ) {
    float d = textureLod( sm, uv + orVogel( i, 24, phi + 1.7 ) * rad, 0.0 ).r;
    s += step( zr, d ); st += step( zr - OR_THICK, d );
  }
  orLitT = st / float( 24 );
  return s / float( 24 );
}
`;

// three 的着色器片段只在第一次用到时改一遍，改出来的文本留着给之后的纸材质用
let chunks: any = null;
function patchedChunks() {
  if (chunks) return chunks;
  chunks = { lights: THREE.ShaderChunk.lights_fragment_begin, shadow: THREE.ShaderChunk.shadowmap_pars_fragment };
  // 主光的影子不直接乘到光上，先记下来：纸的光照要拿它在"亮"和"透出环境色"之间混
  const key = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]';
  const at = chunks.lights.indexOf(key);
  if (at < 0) console.warn('qi3d/paper: 这个版本的 three 改了灯光着色器，纸的影子退回普通的乘法');
  else {
    const end = chunks.lights.indexOf(';', at) + 1, call = chunks.lights.slice(at + 'directLight.color *= '.length, end);
    chunks.lights = `${chunks.lights.slice(0, at)}gPaperShadow = ${call}\n#ifdef PAPERCRAFT_PCSS\ngPaperShadowT = orLitT;\n#else\ngPaperShadowT = gPaperShadow;\n#endif\n${chunks.lights.slice(end)}`;
  }
  // anchor on structure, not comments (built three strips GLSL comments): the BASIC getShadow is the last
  // sampler2D getShadow in the chunk; replace its single depth read with the PCSS result
  const basic = chunks.shadow.lastIndexOf('float getShadow( sampler2D shadowMap');
  const read = basic < 0 ? -1 : chunks.shadow.indexOf('float depth = texture2D( shadowMap, shadowCoord.xy ).r;', basic);
  if (read < 0) console.warn('qi3d/paper: 这个版本的 three 改了影子着色器，软影用不上，退回硬影');
  else {
    chunks.shadow = `${chunks.shadow.slice(0, read)}return mix( 1.0, papercraftPCSS( shadowMap, shadowCoord.xy, shadowCoord.z ), shadowIntensity );\n${chunks.shadow.slice(read)}`
      .replace('#ifdef USE_SHADOWMAP', `#ifdef USE_SHADOWMAP\n${PCSS}`);
  }
  return chunks;
}

/**
 * 哑光的纸：Lambert 加软的明暗交界、影子里透环境色、背光透亮。没有高光也没有环境反射（掠射角上一点光泽就像塑料）。
 * 软影要渲染器用 BasicShadowMap（<PaperStage> 会设）。
 */
export class PaperMaterial extends THREE.MeshLambertMaterial {
  onBeforeCompile(shader: THREE.WebGLProgramParametersWithUniforms) {
    const c = patchedChunks();
    Object.assign(shader.uniforms, { uPaperWrap: PAPER_LIGHT.wrap, uPaperLeak: PAPER_LIGHT.leak, uPaperTrans: PAPER_LIGHT.trans, uPaperTransTint: PAPER_LIGHT.transTint, uPaperPcss: PAPER_LIGHT.pcss });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>', LAMBERT_PAPER)
      .replace('#include <shadowmap_pars_fragment>', c.shadow)
      .replace('#include <lights_fragment_begin>', c.lights);
  }
  customProgramCacheKey() { return 'qi3d-paper'; }
}
