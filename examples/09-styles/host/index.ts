// 写一个画风要用到的公用部件，从这里一起拿。
export { H, W, useGame, useRound } from './game.ts';
export type { Pack, Palette, StyleTokens } from './pack.ts';
export type { G, Ink, Point } from './draw.ts';
export * from './math.ts';
export { useNow, useSteps, useStill, useTick } from './time.ts';
export * from './world.tsx';
export * from './stage.tsx';
export { Target } from './target.tsx';
export { useWindowEvent } from './input.ts';
