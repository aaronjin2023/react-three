// 报馆的院子：一条流程摆成一条送稿的路，每一步是路边一座纸屋，稿车沿路一站一站送过去。
// 这里把 parts.tsx 的零件照流程摆出来：每一站的模式和状态、稿车在哪、选中了谁，都从 store 读；流程的钟就是画面的钟。
import { useFrame, useMemo } from 'qi3d';
import { CloudShadows, Fallers, Ground, Lens, PaperCamera, PaperLights, PaperStage, usePrint } from 'qi3d/paper';
import { SHED, dressYard } from './dress.ts';
import { STEPS, progress, stepState, tick } from './model.ts';
import { House, RiseContext, Standee, Station, Cart, WIND, useMarks, useRise } from './parts.tsx';
import type { Marks } from './parts.tsx';
import { planYard } from './plan.ts';
import type { Plan } from './plan.ts';
import { C, STOCK, printYard } from './prints.ts';
import { useFlow } from './store.ts';

const BOUNDS = { x0: -58, x1: 58, z0: -52, z1: 34 };
const LEAVES = [C.sageLight, C.ochre, C.cream, C.news];
const KINDS = STEPS.map((step) => step.kind);

/** 流程里的第 index 步摆成一站。跑着的时候流程每帧都在变，这里只订阅这一站的模式和状态，变了才重画 */
function Stop({ index, plan, marks }: { index: number; plan: Plan; marks: Marks }) {
  const { id, name, kind } = STEPS[index];
  const mode = useFlow((s) => s.flow.steps[index].mode), state = useFlow((s) => stepState(s.flow, index));
  const selected = useFlow((s) => s.selected === id), select = useFlow((s) => s.select);
  return <Station station={{ id, name, kind, mode, state }} index={index} plan={plan} marks={marks} selected={selected} onSelect={select} />;
}

/** 稿车：在哪两站之间从 store 读；这一段走了几成每帧去问一次 */
function Courier({ plan }: { plan: Plan }) {
  const from = useFlow((s) => s.flow.from), to = useFlow((s) => (s.flow.phase === 'travel' ? s.flow.at : s.flow.from));
  return <Cart plan={plan} from={from} to={to} progress={() => progress(useFlow.getState().flow)} />;
}

/** 流程的钟：每帧让流程往前走 dt 秒 */
function Clock() {
  const act = useFlow((s) => s.act);
  useFrame((_, dt) => act(tick, dt));
  return null;
}

/** 台子里面的那一层：要用到台子备的纸，所以单独是一个组件 */
function Scene() {
  const plan = useMemo(() => planYard(STEPS.length), []);
  const draw = useMemo(() => printYard(plan), [plan]);
  const { items, trees } = useMemo(() => dressYard(plan, KINDS), [plan]);
  const treePrints = [usePrint(...trees[0], { back: 'mirror' }), usePrint(...trees[1], { back: 'mirror' }), usePrint(...trees[2], { back: 'mirror' })];
  const marks = useMarks();
  const rise = useRise();
  // 清晰带跟着稿车在前后两排之间挪
  const to = useFlow((s) => (s.flow.phase === 'travel' ? s.flow.at : s.flow.from));
  const focusZ = plan.at(plan.stopAt(to)).z * 0.35 - 2;
  return (
    <RiseContext.Provider value={rise}>
      <PaperCamera pitch={47} dist={66} target={[0, 1.5, -0.5]} fit={0.9} drag />
      {/* 上午的光：比默认的白一些，不然整页偏黄 */}
      <PaperLights color="#fff0d8" fill="#e2e4de" sky="#f3f1e8" leak="#8f6a52" />
      {/* 清晰带比纸模的惯例宽：这是个工具，两排的招牌都得看得清 */}
      <Lens
        focus={[0, 1.2, focusZ]} ease={1.5} focusBand={0.42} ramp={0.38} maxBlur={18} exposure={0.82} contrast={1.18} vignette={0.03}
        haze="#cbbfa6" greenDesat={0.15} tint={[0.99, 0.995, 1.0]} saturation={0.92} aoTint="#4a3626" shadowTint="#33261c"
      />
      <Ground bounds={BOUNDS} draw={draw} />

      <Clock />
      <House {...SHED} />
      {STEPS.map((step, i) => <Stop key={step.id} index={i} plan={plan} marks={marks} />)}
      {items.map((item, i) => <Standee key={i} {...item} print={item.tree === undefined ? undefined : treePrints[item.tree]} />)}
      <Courier plan={plan} />

      <Fallers count={34} cut="leaf" colors={LEAVES} size={[0.08, 0.15]} fall={[0.22, 0.5]} sway={0.9} drift={1.6} land={5} wind={WIND} seed={23} />
      <CloudShadows count={3} wind={WIND} seed={23} />
    </RiseContext.Provider>
  );
}

/** 报馆的院子，一整个画面（自带机位、光和镜头）。翻折出不出纸声从 store 读 */
export function Yard() {
  const sound = useFlow((s) => s.sound);
  return (
    <PaperStage stock={STOCK} ground={C.ground} sound={sound}>
      <Scene />
    </PaperStage>
  );
}
