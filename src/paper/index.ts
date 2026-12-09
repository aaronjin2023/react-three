// qi3d/paper：纸模。立体书式的小世界：印好的卡片从印好的纸面上立起来，软的影子，一只从上往下看的微距镜头。
//   <PaperStage> <PaperCamera /> <PaperLights /> <Lens /> <Ground draw={…} />
//     <Popup x z open> <Card outline paint /> </Popup> …
//   </PaperStage>
// 只依赖 three 和 qi3d 自己。印刷、着色器、弹簧、纸声的算法来自 papercraft 技能 v0.7.0（作者 xikhar，MIT），各文件头上写了出处。
export { PaperStage, PaperCamera, PaperLights, Ground, usePaper, lensFor } from './stage.ts';
export { Lens, LENS_DEFAULTS } from './lens.ts';
export { Popup, useFold } from './popup.ts';
export { Card, Cross, BoxFold, usePrint, clipHalf } from './card.ts';
export { Fallers, Puffs, CloudShadows, cuts } from './life.ts';
export { PaperMaterial, PAPER_LIGHT } from './material.ts';
export { FlapSpring, windSway } from './motion.ts';
// 画印刷用的小工具：随机数、调色、现成的轮廓、从一幅画里描出轮廓、沿控制点走的平滑路线
export { rng, mix, shade, rgba, bbox, shape, draw2, drawnPiece, fillLeaf, fillLimb, pathLine } from './print.ts';

export type { Box, Ink, LayerOptions, MarkKind, Outline, Paint, Piece, Print, Pt } from './print.ts';
export type { GroundTools, Paper } from './stage.ts';
export type { CardProps, PrintOptions, Printed } from './card.ts';
export type { PopupProps } from './popup.ts';
