// 桌上的七张纸片：每张写一样 3D 和 SVG 两边共用的东西。换内容只改这里。
export type Card = { name: string; note: string; tint: string; ink: string };

export const CARDS: Card[] = [
  { name: '组件', note: '函数进 · 元素出', tint: '#e5482d', ink: '#fff6ec' },
  { name: '状态', note: 'useState', tint: '#f2c66d', ink: '#15171a' },
  { name: '副作用', note: 'useEffect', tint: '#15171a', ink: '#f2efe8' },
  { name: '上下文', note: 'createContext', tint: '#8fb4ff', ink: '#15171a' },
  { name: 'store', note: 'createStore', tint: '#fbf9f3', ink: '#15171a' },
  { name: 'key', note: '换顺序不重建', tint: '#8fc06a', ink: '#15171a' },
  { name: '等待', note: 'Suspense', tint: '#ef8a70', ink: '#15171a' },
];
