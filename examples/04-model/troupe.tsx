// 角色：<Model> 加载 GLB，没好之前 <Suspense> 显示占位，出错由 <ErrorBoundary> 接住。
// 同一个文件摆多份，每份是独立克隆；animation 换名字时自动交叉淡入淡出。
import { ErrorBoundary, Suspense } from 'qi3d';
import { Camera, Capsule, Label, Model, OrbitControls, Spin, Studio } from 'qi3d/kit';
import { useShow } from './store.ts';

/** 模型还没到的时候站在原地的占位 */
export function Loading({ text = '加载模型…' }) {
  return (
    <>
      <Spin speed={2.5} position={[0, 0.7, 0]}>
        <Capsule args={[0.28, 0.7, 4, 12]} color="#e5482d" wireframe castShadow={false} />
      </Spin>
      <Label text={text} position={[0, 1.75, 0]} size={0.16} color="#15171a" />
    </>
  );
}

/** 同一个模型排成一队：count 个，都做 animation 这个动作，越靠边的越往后站 */
export function Troupe({ src, animation, count }: { src: string; animation: string; count: number }) {
  return Array.from({ length: count }, (_, i) => {
    const offset = i - (count - 1) / 2;
    return (
      <Model
        key={i}
        src={src}
        animation={animation}
        position={[offset * 1.15, 0, -Math.abs(offset) * 0.55]}
        rotation-y={-offset * 0.28}
      />
    );
  });
}

/** 整个台子：灯、镜头，和照 store 排出来的队伍 */
export function Stage({ src }: { src: string }) {
  const animation = useShow((s) => s.animation);
  const count = useShow((s) => s.count);
  return (
    <Studio background="#e9e4d8" ground="#ddd6c6" fog={[9, 26]} size={12} sun={[3, 6, 4]}>
      <Camera position={[0.6, 1.25, 4.4]} lookAt={[0, 0.62, 0]} fov={32} />
      <OrbitControls target={[0, 0.62, 0]} maxPolarAngle={1.52} minDistance={2} maxDistance={10} />
      <ErrorBoundary fallback={(err) => <Label text={`加载失败：${err.message}`} position={[0, 1, 0]} size={0.14} color="#e5482d" />}>
        <Suspense fallback={<Loading />}>
          <Troupe src={src} animation={animation} count={count} />
        </Suspense>
      </ErrorBoundary>
    </Studio>
  );
}
