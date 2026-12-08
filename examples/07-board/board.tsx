// 任务沙盘的场景：桌上三个托盘，一个任务一块木块，全由 store 里的 tasks 摆出来。
// 拖动只是过程（按住了谁、拖到哪，是这里自己的状态），松手时才改 store。零件在 parts.tsx。
import { useEffect, useState } from 'qi3d';
import { OrbitControls, Studio } from 'qi3d/kit';
import { useDragging } from './drag.ts';
import { TARGET, layout } from './layout.ts';
import type { Press } from './layout.ts';
import { STATUSES } from './model.ts';
import { Block, Desk, DeskProps, Sign, SlotMark, Tray } from './parts.tsx';
import { useBoard } from './store.ts';

/** 三个托盘和上面的木块。手按在木块上的那一阵 onBusy(true)：镜头的拖动要让开 */
function TaskBoard({ onBusy }: { onBusy(busy: boolean): void }) {
  const tasks = useBoard((s) => s.tasks), filter = useBoard((s) => s.filter), selected = useBoard((s) => s.selected);
  const select = useBoard((s) => s.select), move = useBoard((s) => s.move);
  const [press, setPress] = useState<Press | null>(null);
  const drag = useDragging(press, tasks, filter, (id, drop, cancelled) => {
    setPress(null);
    if (cancelled) return;
    if (drop) move(drop.id, drop.status, drop.before);
    else select(selected === id ? null : id); // 没拖开：算点了一下
  });
  const busy = !!press;
  useEffect(() => onBusy(busy), [busy]);
  const placed = layout(tasks, filter, drag);
  const mark = placed.find((p) => p.task.id === (drag ? drag.id : selected));
  return (
    <>
      {STATUSES.map((status, zone) => (
        <group key={status.id}>
          <Tray zone={zone} />
          <Sign zone={zone} text={`${status.name} · ${placed.filter((p) => p.zone === zone).length}`} />
        </group>
      ))}
      {placed.map(({ task, x, y, z }) => {
        const held = drag?.id === task.id;
        return (
          <Block
            key={task.id} id={task.id} title={task.title} project={task.project} priority={task.priority} done={task.status === 'done'}
            x={held ? drag.x : x} y={held ? 0 : y} z={held ? drag.z : z}
            mode={held ? 'held' : task.id === selected ? 'picked' : 'rest'} onPress={setPress}
          />
        );
      })}
      {mark && <SlotMark x={mark.x} y={mark.y} z={mark.z} />}
    </>
  );
}

export function Scene() {
  const [busy, setBusy] = useState(false); // 手按在木块上：镜头别跟着转
  return (
    <Studio background="#dccfb9" ground={false} fog={[40, 110]} size={26} sun={[-5, 13, 6]} intensity={1.05}>
      <OrbitControls
        enabled={!busy} target={TARGET} minDistance={5} maxDistance={70}
        minPolarAngle={0.08} maxPolarAngle={1.3} minAzimuthAngle={-1} maxAzimuthAngle={1}
      />
      <Desk />
      <DeskProps />
      <TaskBoard onBusy={setBusy} />
    </Studio>
  );
}
