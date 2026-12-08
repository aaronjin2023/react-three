// papercraft/ 是原样带进来的纸模库（JS，没有类型声明）。这里只告诉 TypeScript 它存在；
// main.tsx 在接它的地方自己标类型（Piece、Print、Hinge……）。
declare module 'papercraft/*';
