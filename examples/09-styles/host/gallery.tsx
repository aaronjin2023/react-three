// 画布里的那一局：把画风的 tokens 和"减少动效"的开关交给场景；场景没起来就在提示那行说明白。
import { ErrorBoundary, Suspense, useEffect } from 'qi3d';
import { CALM, useRound } from './game.ts';
import type { Pack } from './pack.ts';
import { Still, useMediaQuery } from './time.ts';
import { Tokens } from './world.tsx';

/** 场景没起来（多半是素材没加载到）：在提示那一行说明白 */
function Failed({ error }: { error: Error }) {
  const { hint } = useRound();
  useEffect(() => {
    console.error(error);
    hint(`这个场景的素材没加载出来：${error.message}`);
  }, [error]);
  return null;
}

export function Gallery({ pack }: { pack: Pack }) {
  const still = useMediaQuery(CALM);
  return (
    <Tokens.Provider value={pack.tokens}>
      <Still.Provider value={still}>
        <ErrorBoundary fallback={(error) => <Failed error={error} />}>
          <Suspense fallback={null}>
            <pack.Scene />
          </Suspense>
        </ErrorBoundary>
      </Still.Provider>
    </Tokens.Provider>
  );
}
