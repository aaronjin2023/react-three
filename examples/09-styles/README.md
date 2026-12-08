# 画风图鉴（示例 09）

十三种画风，每种一个能玩完的小场景，都用 qi3d 的组件写。入口是 `main.tsx`（页面的组件树），`index.html` 里只有一个挂载点和样式，地址里的 `?style=<编号>` 选画风。

## 出处

画风、配色、小场景的设计和玩法出自 [Game-Anything](https://github.com/HKUDS/Game-Anything)（HKUDS）的风格包 `harness/kits/style-packs/`，移植时对照的是它 2026-12-06 的版本（5385cdc）。那边每个场景是直接调 three.js 或画布写的，这里改写成 qi3d 的声明式组件；数值、配色、文案照原样。

- 代码：Game-Anything 以 MIT 许可发布，许可全文在本目录的 `LICENSE-Game-Anything.txt`
- 模型和贴图：`assets/` 里的 png、glb 全部是 Kenney Vleugels 的 CC0 素材，来源见那边的 README
- 没带过来的：原版的显示字体（中文本来就落到系统字体）、音效

风格包的 `pack.json` 里各有一条指向商业游戏截图的参考链接，这里没有用，也不模仿那些游戏的画面。

## 文件

| 文件 | 内容 |
| --- | --- |
| `packs/<编号>.tsx` | 一个画风：名字、文案、一组配色和圆角（`tokens`）、它自己的几条页面样式（`css`）、场景组件（`Scene`） |
| `host/index.ts` | 写一个画风要用到的公用部件，都从这里拿 |
| `host/game.ts` | 一局的进度，一个带动作的 store：`progress(n)` 数到 `goal` 就完成，`miss`、`notice`、`hint`、`lose` 管那几行字。不碰 DOM，`test/styles.test.js` 测的就是它 |
| `host/time.ts` | 时间：`useNow()` 取这一局的第几秒，`useTick((t, still) => …)` 每帧回调，`useSteps(since, marks)` 一段过程走到第几步，`useStill()` 是"减少动效"的开关 |
| `host/world.tsx` | 三维舞台 `World`，照画风配好的表面 `Surface`，积木 `Block`、`Ball`、`Rod`、`Disc`，GLB 小模型 `Piece` |
| `host/stage.tsx` | 二维舞台 `Stage`（坐标就是 960×560 画面上的像素），画出来的层 `Paint`、`LivePaint`、`Pixels`，图片 `Sprite`、`useImage` |
| `host/target.tsx` | 能点的 `Target`：一个真的按钮（写在 `<Html>` 里的页面组件），键盘和读屏都能用 |
| `host/input.ts` | `useWindowEvent`：键盘这类落在整个窗口上的事件 |
| `host/chrome.tsx` | 画布外面那一圈页面，都是 `qi3d/dom` 的组件：换皮 `Skin`、画风列表 `PackList`、压着标题、计数、提示、结果的 `Room`（只有入口用） |
| `host/gallery.tsx` | 画布里的那一局 `Gallery`：把画风的 tokens 和"减少动效"的开关交给场景（只有入口用） |
| `host/math.ts`、`host/draw.ts` | 缓动、随机数；画布 2D 的几个画法 |
| `host/pack.ts` | 类型：一个画风要交出哪些东西（`Pack`）、配色和圆角（`StyleTokens`） |

## 一个画风怎么写

每个 `packs/<编号>.tsx` 从上到下是同样的几段：

1. **规则、画法**：常量和纯函数（这一刻的位置怎么算、一张图怎么画），不碰状态
2. **玩法**：一个 `useXxx` hook 管这一局玩到哪了。状态是 `useState` / `useReducer`，记的是"发生过什么、在第几秒"（比如每棵树摘下的时刻），不记每帧的中间值；进度用 `useRound()` 的动作报给页面
3. **部件**：各管一件事的小组件。状态从 props 进来，自己的动画写在自己的 `useTick` 里，照"现在第几秒"和 props 里的时刻算出姿势；能点的东西自己带着 `<Target>`
4. **场景**：`Scene` 只调玩法 hook、把部件摆上台

最短的一个是 `packs/low-poly-diorama.tsx`，可以照着抄。

## 加一个画风

抄一份 `packs/<编号>.tsx`（结尾的 `satisfies Pack` 会查它交的东西齐不齐），在 `main.tsx` 的 `PACKS` 里加上。三维场景包在 `<World>` 里，二维的包在 `<Stage>` 里。`<Target>` 别直接放在自己会挂起等素材的组件里（调了 `useImage` 的那个组件），把等素材的部分拆成子组件，不然按钮的 Tab 顺序会跟着素材到的先后走。
