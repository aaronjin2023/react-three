// 角色：<Model> 加载 GLB，没好之前 <Suspense> 显示占位，出错由 <ErrorBoundary> 接住。
// 同一个文件摆多份，每份是独立克隆；animation 换名字时自动交叉淡入淡出。
import { ErrorBoundary, Suspense, createRoot, createStore } from 'qi3d';
import { Camera, Capsule, Label, Model, OrbitControls, Spin, Studio } from 'qi3d/kit';

const SRC = './wanderer.glb';
type Show = { animation: string; count: number };
const useShow = createStore<Show>(() => ({ animation: 'idle', count: 1 }));

function Loading() {
  return (
    <>
      <Spin speed={2.5} position={[0, 0.7, 0]}>
        <Capsule args={[0.28, 0.7, 4, 12]} color="#e5482d" wireframe castShadow={false} />
      </Spin>
      <Label text="加载模型…" position={[0, 1.75, 0]} size={0.16} color="#15171a" />
    </>
  );
}

function Troupe() {
  const { animation, count } = useShow();
  return Array.from({ length: count }, (_, i) => {
    const offset = i - (count - 1) / 2;
    return (
      <Model
        key={i}
        src={SRC}
        animation={animation}
        position={[offset * 1.15, 0, -Math.abs(offset) * 0.55]}
        rotation-y={-offset * 0.28}
      />
    );
  });
}

function App() {
  return (
    <Studio background="#e9e4d8" ground="#ddd6c6" fog={[9, 26]} size={12} sun={[3, 6, 4]}>
      <Camera position={[0.6, 1.25, 4.4]} lookAt={[0, 0.62, 0]} fov={32} />
      <OrbitControls target={[0, 0.62, 0]} maxPolarAngle={1.52} minDistance={2} maxDistance={10} />
      <ErrorBoundary fallback={(err) => <Label text={`加载失败：${err.message}`} position={[0, 1, 0]} size={0.14} color="#e5482d" />}>
        <Suspense fallback={<Loading />}>
          <Troupe />
        </Suspense>
      </ErrorBoundary>
    </Studio>
  );
}

createRoot(document.getElementById('stage')!).render(<App />);

// 页面按钮 ↔ store
for (const b of document.querySelectorAll<HTMLElement>('[data-set]')) {
  const [field, raw] = b.dataset.set!.split(':') as [keyof Show, string];
  const value = field === 'count' ? Number(raw) : raw;
  b.addEventListener('click', () => useShow.setState({ [field]: value }));
  const sync = (s: Show) => b.setAttribute('aria-pressed', String(s[field] === value));
  useShow.subscribe(sync);
  sync(useShow.getState());
}
