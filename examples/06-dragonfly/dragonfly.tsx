// 机械蜻蜓：七十来个零件拼起来。每个零件只声明"装好时在哪、拆开时去哪"（<Piece>），
// 拆到几成、谁被单独拔了出来、扇不扇翅，都从 store 读。零件在 parts.tsx，尺寸在 anatomy.ts，外观在 look.ts。
import * as THREE from 'three';
import { useEffect, useThree } from 'qi3d';
import { Box, Cone, Cylinder, Float, Sphere, Spin, Torus } from 'qi3d/kit';
import { ANKLE, BOLTS, CLAW, G, GAP, GAZE, HIP, KNEE, LEGS, LIFT, SEGMENTS, TAIL, VENTS, WINGS, onShell } from './anatomy.ts';
import type { Vec3 } from './anatomy.ts';
import { M } from './look.ts';
import { Flap, Gear, Part, Sides, Strut } from './parts.tsx';
import type { PartProps } from './parts.tsx';
import { useRig } from './store.ts';

const sd = (side: number) => (side > 0 ? '右' : '左');
const MAX_DELAY = 0.5;
const ease = (x: number) => x * x * (3 - 2 * x);
// 每个零件有自己的起步时刻：外层的先走、里层的后走；收回来时顺序自然反过来
const localT = (t: number, delay: number) => ease(Math.min(1, Math.max(0, (t - delay) / (1 - MAX_DELAY))));

/** 接到 store 上的零件：自己走到几成从 store 算（被单独拔出来就是走到头），点一下把自己拔出来，装上时报个到 */
function Piece({ id, delay = 0, ...part }: Omit<PartProps, 't' | 'tagClass' | 'onPress'> & { id: string; delay?: number }) {
  const t = useRig((s) => (s.pulled[id] ? 1 : localT(s.explode, delay)));
  const pull = useRig((s) => s.pull), enlist = useRig((s) => s.enlist);
  useEffect(() => {
    enlist(1);
    return () => enlist(-1);
  }, []);
  return <Part {...part} t={t} tagClass="bubble" onPress={() => pull(id)} />;
}

/** 黄铜齿轮：拆开后慢下来 */
function Cog({ speed, ...props }: { geometry: THREE.BufferGeometry; speed: number; position?: Vec3 }) {
  const explode = useRig((s) => s.explode);
  return <Gear {...props} material={M.brass} speed={speed * (1.15 - explode)} />;
}

// ---------- 头 ----------
function Head() {
  return (
    <>
      <Piece id="neck" name="颈环" at={[0, 0, 2.38]} out={[0, 0, 0.6]} delay={0.22} tag={0.35}>
        <Cylinder args={[0.13, 0.16, 0.22, 20]} rotation-x={Math.PI / 2} material={M.steel} />
        <Torus args={[0.17, 0.03, 10, 28]} material={M.bare} />
      </Piece>
      <Piece id="skull" name="颅壳" at={[0, 0.03, 2.72]} out={[0, 0, 1.15]} delay={0.14}>
        <Sphere args={[0.3, 32, 20]} scale={[1, 0.84, 0.9]} material={M.plate} />
        <Box args={[0.05, 0.02, 0.26]} position={[0, 0.245, 0.04]} rotation-x={-0.2} material={M.steel} />
      </Piece>
      <Sides>
        {(side) => (
          <Piece id={`eye${side}`} name={`${sd(side)}复眼`} at={[0.26, 0.09, 2.84]} out={[0.8, 0.28, 1.3]} delay={0.05} tag={0.5}>
            {/* 贴图上的小格在球的极点会挤成一团：把极点转到朝外前方，盖上一颗镜头 */}
            <group quaternion={GAZE}>
              <Sphere args={[0.33, 48, 32]} material={M.eye} />
              <Cylinder args={[0.05, 0.062, 0.03, 24]} position-y={0.324} material={M.gunmetal} />
              <Sphere args={[0.026, 16, 12]} position-y={0.334} material={M.glass} />
            </group>
          </Piece>
        )}
      </Sides>
      <Piece id="jaw" name="口器" at={[0, -0.17, 2.95]} out={[0, -0.45, 1.7]} delay={0.02} tag={0.3}>
        <Sides>
          {() => <Cone args={[0.045, 0.26, 6]} position={[0.08, 0, 0.08]} rotation={[Math.PI / 2, 0, -0.25]} material={M.steel} />}
        </Sides>
        <Box args={[0.2, 0.05, 0.1]} position={[0, 0.02, -0.06]} material={M.gunmetal} />
      </Piece>
      <Piece id="antenna" name="触角传感器" at={[0, 0.26, 2.86]} out={[0, 0.75, 1.5]} delay={0}>
        <Sides>
          {() => (
            <>
              <Strut from={[0.07, 0, 0]} to={[0.2, 0.3, 0.32]} radius={0.014} tip={0.006} material={M.steel} />
              <Sphere args={[0.024, 10, 8]} position={[0.2, 0.3, 0.32]} material={M.brass} />
            </>
          )}
        </Sides>
      </Piece>
    </>
  );
}

// ---------- 胸腔：壳、主梁、动力核心、齿轮、连杆 ----------
function Thorax() {
  return (
    <>
      <Piece id="spine" name="主梁" at={[0, 0.02, 1.52]} delay={0.5} tag={0.3}>
        <Box args={[0.1, 0.1, 1.5]} material={M.steel} />
        {[-0.52, 0.52].map((z) => <Box key={z} args={[0.36, 0.035, 0.06]} position={[0, 0, z]} material={M.gunmetal} />)}
        {[[-0.45, 0.36], [0.05, 0.4], [0.5, 0.33]].map(([z, r]) => <Torus key={z} args={[r, 0.014, 8, 48]} position={[0, -0.02, z]} material={M.gunmetal} />)}
      </Piece>
      <Piece id="core" name="动力核心" at={[0, 0.02, 1.52]} out={[0, 0.25, 0]} delay={0.46} tag={0.5}>
        <Sphere args={[0.17, 32, 20]} material={M.copper} />
        <Spin speed={[0.7, 1.1, 0]}>
          <Torus args={[0.26, 0.014, 8, 48]} material={M.brass} castShadow={false} />
          <Torus args={[0.26, 0.014, 8, 48]} rotation-x={Math.PI / 2} material={M.brass} castShadow={false} />
          <Torus args={[0.26, 0.014, 8, 48]} rotation-y={Math.PI / 2} material={M.brass} castShadow={false} />
        </Spin>
      </Piece>
      <Piece id="dorsal" name="背甲" at={[0, 0, 0.72]} out={[0, 1.45, 0]} delay={0.34} tag={0.75}>
        <mesh geometry={G.dorsal} material={M.oxide} rotation-x={Math.PI / 2} castShadow />
      </Piece>
      <Piece id="belly" name="腹甲" at={[0, 0, 0.72]} out={[0, -0.85, 0]} delay={0.36} tag={0.2}>
        <mesh geometry={G.belly} material={M.gunmetalShell} rotation-x={Math.PI / 2} castShadow />
      </Piece>
      <Sides>
        {(side) => (
          <>
            <Piece id={`shell${side}`} name={`${sd(side)}侧舱壳`} at={[0, 0, 0.72]} out={[1.4, 0, 0]} delay={0.3} tag={0.7}>
              <mesh geometry={G.shell} material={M.plate} rotation-x={Math.PI / 2} castShadow receiveShadow />
              <mesh geometry={G.shell} material={M.liner} rotation-x={Math.PI / 2} scale={0.97} position={[0, 0, 0.025]} />
              <mesh geometry={G.collar} material={M.brass} rotation-x={Math.PI / 2} />
              {VENTS.map((v, i) => <Box key={i} args={[0.02, 0.032, 0.36]} {...v} material={M.liner} castShadow={false} />)}
              <Sphere args={[0.026, 12, 8]} {...onShell(0.405, Math.PI / 2 + 0.3, 1.3)} material={M.lamp} castShadow={false} />
            </Piece>
            {/* 螺栓比壳先走、走得更远 */}
            <Piece id={`bolts${side}`} name={`${sd(side)}舱壳螺栓`} at={[0, 0, 0.72]} out={[2.4, 0, 0]} delay={0.2} tag={0.7}>
              {BOLTS.map(([x, y, z, turn]) => (
                <Cylinder key={`${y}${z}`} args={[0.03, 0.03, 0.035, 6]} position={[x, y, z]} rotation-z={turn} material={M.bare} />
              ))}
            </Piece>
            <Piece id={`gears${side}`} name={`${sd(side)}齿轮组`} at={[0.21, -0.03, 1.2]} out={[0.72, -0.12, 0]} delay={0.42} tag={0.4}>
              <Cog geometry={G.gearBig} speed={1.6} />
              <Cog geometry={G.gearSmall} speed={(-1.6 * 16) / 9} position={[0, 0.06, 0.385]} />
              <Cylinder args={[0.03, 0.03, 0.2, 12]} rotation-z={Math.PI / 2} position={[-0.08, 0, 0]} material={M.steel} />
            </Piece>
            <Piece id={`rod${side}`} name={`${sd(side)}翼驱动连杆`} at={[0.08, 0.1, 1.67]} out={[0.42, 0.8, 0]} delay={0.38} tag={0.35}>
              {[0.3, -0.31].map((z) => (
                <group key={z}>
                  <Strut from={[0, 0, z]} to={[0.27, 0.19, z]} radius={0.02} material={M.steel} />
                  <Strut from={[0, 0, z]} to={[0.13, 0.09, z]} radius={0.034} material={M.gunmetal} />
                </group>
              ))}
            </Piece>
          </>
        )}
      </Sides>
    </>
  );
}

// ---------- 翅：伺服 + 翼膜 + 翅脉 + 翼梁 ----------
function Wing({ side, pair }: { side: number; pair: keyof typeof WINGS }) {
  const w = WINGS[pair];
  const power = useRig((s) => (s.flap ? Math.max(0, 1 - s.explode * 6) : 0)); // 一拆开就不扇了
  const who = `${sd(side)}${w.label}`, id = `wing-${pair}${side}`;
  const ribs = [0.22, 0.45, 0.68, 0.88].map((f) => f * w.L);
  const mid: Vec3 = [w.L * 0.5, 0, -0.12]; // 名牌挂在翼展中段，别都挤在翅根
  return (
    <>
      <Piece id={`${id}-servo`} name={`${who}翼伺服`} at={[0.36, 0.28, w.z]} out={[0.85, 0.75, w.zOut * 0.35]} delay={0.26} tag={0.3}>
        <Box args={[0.2, 0.13, 0.26]} material={M.gunmetal} />
        <Cylinder args={[0.055, 0.055, 0.32, 16]} rotation-x={Math.PI / 2} position={[0.09, 0.03, 0]} material={M.bare} />
      </Piece>
      <Piece id={id} name={`${who}翼`} at={[0.45, 0.31, w.z]} rot={[0, w.sweep, 0]} out={[1.9, w.lift, w.zOut]} delay={0} tag={0.4}>
        <Flap power={power} phase={w.phase}>
          {/* 翅膀的二维坐标系平放下来：u → 翼展方向，v → 机头方向 */}
          <group rotation-x={Math.PI / 2}>
            <Piece id={`${id}-film`} name={`${who}翼膜`} tag={mid}>
              <mesh geometry={w.film} material={M.film} />
            </Piece>
            <Piece id={`${id}-veins`} name={`${who}翅脉`} out={[0, 0, -0.24]} delay={0.04} tag={mid}>
              <lineSegments geometry={w.lattice} material={M.vein} />
            </Piece>
            <Piece id={`${id}-spar`} name={`${who}翼梁`} out={[0, 0, -0.5]} delay={0.08} tag={mid}>
              <Strut from={[0, 0.05, 0]} to={[w.L, 0.01, 0]} radius={0.018} tip={0.005} material={M.steel} />
              {ribs.map((u) => {
                const [lead, trail] = w.chord(u);
                return <Strut key={u} from={[u, lead, 0]} to={[u - 0.07, trail, 0]} radius={0.009} tip={0.005} material={M.steel} />;
              })}
              <Box args={[0.3, 0.075, 0.014]} position={[w.L * 0.86, 0.045, 0]} material={M.oxide} castShadow={false} />
            </Piece>
          </group>
        </Flap>
      </Piece>
    </>
  );
}

// ---------- 足 ----------
function Leg({ side, leg }: { side: number; leg: (typeof LEGS)[number] }) {
  const who = `${sd(side)}${leg.label}足`, id = `leg-${leg.key}${side}`;
  return (
    <Piece id={id} name={who} at={[0.2, -0.3, leg.z]} rot={[0, leg.yaw, 0]} out={[0.85, -1.05, (leg.z - 1.6) * 1.4]} delay={0.1} tag={0.25}>
      <Sphere args={[0.065, 20, 14]} material={M.bare} />
      <Strut from={HIP} to={KNEE} radius={0.032} tip={0.026} material={M.steel} />
      <Piece id={`${id}-shin`} name={`${who}胫节`} out={[0.2, -0.42, 0]} delay={0.02} tag={0}>
        <Sphere args={[0.048, 20, 14]} position={KNEE} material={M.bare} />
        <Strut from={KNEE} to={ANKLE} radius={0.024} tip={0.016} material={M.gunmetal} />
        <Strut from={ANKLE} to={CLAW} radius={0.016} tip={0.002} material={M.steel} />
      </Piece>
    </Piece>
  );
}

// ---------- 腹 ----------
function Abdomen() {
  return (
    <>
      {SEGMENTS.map(({ i, len, r0, r1, pitch, joint, center }) => (
        <group key={i}>
          <Piece id={`ring${i}`} name={`第 ${i + 1} 节关节环`} at={joint} rot={[-pitch, 0, 0]} out={[0, 0, -GAP * (i + 1) + GAP / 2]} delay={0.08 + i * 0.035} tag={r0 + 0.2}>
            <Torus args={[r0 * 1.02, 0.028, 12, 48]} material={M.bare} />
          </Piece>
          {/* 这一节自己的坐标系：+Y 指向尾端，+Z 朝上 */}
          <Piece id={`seg${i}`} name={`腹部第 ${i + 1} 节`} at={center} rot={[-(Math.PI / 2 + pitch), 0, 0]} out={[0, 0, -GAP * (i + 1)]} delay={0.1 + i * 0.035} tag={0}>
            <Cylinder args={[r1, r0, len * 0.9, 24]} material={M.rusted} />
            {/* 每节一道黄铜箍 */}
            <Cylinder args={[r1 * 1.05 + 0.008, r0 * 1.02 + 0.004, 0.02, 32]} position={[0, -len * 0.2, 0]} material={M.brass} />
            <Box args={[0.05, len * 0.5, 0.035]} position={[0, 0, (r0 + r1) / 2 + 0.008]} material={M.steel} />
            <Sides>{() => <Box args={[0.03, len * 0.3, 0.07]} position={[(r0 + r1) / 2, len * 0.12, 0]} material={M.liner} />}</Sides>
          </Piece>
        </group>
      ))}
      <Piece id="tail" name="尾须与尾灯" at={[0, TAIL.y, TAIL.z]} out={[0, 0, -GAP * 11]} delay={0.46} tag={0.3}>
        <Sphere args={[0.06, 16, 12]} material={M.lamp} />
        <Sides>{() => <Strut from={[0.03, 0, 0]} to={[0.12, 0.02, -0.34]} radius={0.022} tip={0.004} material={M.steel} />}</Sides>
      </Piece>
    </>
  );
}

/** 机械蜻蜓，悬在 LIFT 这么高 */
export function Dragonfly() {
  const raycaster = useThree((s) => s.raycaster);
  useEffect(() => { // 线默认 1 个单位内都算碰到，翅脉会抢走悬停
    const before = raycaster.params.Line.threshold;
    raycaster.params.Line.threshold = 0.02;
    return () => { raycaster.params.Line.threshold = before; };
  }, [raycaster]);
  return (
    <Float position={[0, LIFT, 0.4]} amplitude={0.09} speed={1.1} tilt={0.02}>
      <Head />
      <Thorax />
      <Sides>
        {(side) => (
          <>
            <Wing side={side} pair="fore" />
            <Wing side={side} pair="hind" />
            {LEGS.map((leg) => <Leg key={leg.key} side={side} leg={leg} />)}
          </>
        )}
      </Sides>
      <Abdomen />
    </Float>
  );
}
