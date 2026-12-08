// 小镇：把 parts.tsx 的零件照 data.ts 摆出来。昼夜和选中的房子从 store 读；点了哪间房子，写回 store。
import { Html, OrbitControls, Studio } from 'qi3d/kit';
import { CARS, CLOUDS, FOREST, HOUSES, ROAD, WINDMILL } from './data.ts';
import { Car, Cloud, Forest, House, Plaza, Stars, Windmill } from './parts.tsx';
import { useWorld } from './store.ts';

/** 房子们：选中的那间抬起来、头顶挂名牌 */
function Houses() {
  const night = useWorld((s) => s.night);
  const selected = useWorld((s) => s.selected);
  const select = useWorld((s) => s.select);
  return HOUSES.map(({ id, name, note, ...house }) => (
    <House key={id} {...house} lit={night} raised={selected === id} onPress={() => select(selected === id ? null : id)}>
      {selected === id && <Html className="bubble" text={`${name} · ${note}`} />}
    </House>
  ));
}

/** 天上：白天是云，夜里是星星 */
function Sky() {
  const night = useWorld((s) => s.night);
  return night ? <Stars /> : CLOUDS.map((cloud, i) => <Cloud key={i} {...cloud} />);
}

function Traffic() {
  const night = useWorld((s) => s.night);
  return CARS.map((car, i) => <Car key={i} {...car} lights={night} />);
}

export function Town() {
  const night = useWorld((s) => s.night);
  return (
    <Studio
      background={night ? '#0e1422' : '#bfe3f2'}
      ground={night ? '#27382c' : '#8fc06a'}
      intensity={night ? 0.22 : 1}
      fog={[16, 48]}
      size={24}
      sun={night ? [-6, 9, -3] : [6, 10, 4]}
    >
      <OrbitControls target={[0, 0.6, 0]} maxPolarAngle={1.45} minDistance={6} maxDistance={26} />
      <Plaza {...ROAD} paving={night ? '#5a5346' : '#e3d6b8'} />
      <Houses />
      <Traffic />
      <Windmill position={WINDMILL.at} rotation-y={WINDMILL.turn} />
      <Forest {...FOREST} />
      <Sky />
    </Studio>
  );
}
