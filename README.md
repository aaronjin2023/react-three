# 砌 qi3d

基于 three.js、理念与 React 一致的声明式 3D 场景框架：**你描述场景应该是什么样，它负责把 three 对象改成那样。**

- 组件、props、状态、hooks、context、单向数据流，语义照 React
- three 的每个类直接就是一个标签，不用学另一套对象模型
- 自带 3D 需要的那几样：每帧回调、射线拾取事件、资源加载挂起
- `qi3d/kit`：布光、相机控制、形体、模型、文字、浮层、实例化、缓动，拿来就能搭
- `qi3d/dom`：页面。按钮、面板也用组件写，3D 画面用 `<Canvas>` 放进页面的组件树，见下面的[页面](#页面)
- `qi3d/paper`：纸模。印出来的卡片、折页、软影、微距镜头，见下面的[纸模](#纸模)
- `qi3d/bricks`：拼插积木。带凸点的塑料块，照一份数据一块块落下来搭成东西，见下面的[积木](#积木)
- `qi3d/clay`：黏土。揉的团、压的板、搓的条，带指纹和手痕，一格一格地动，见下面的[黏土](#黏土)
- 不依赖 React；运行时只依赖 three。核心约一千行，可以不经构建直接在浏览器里用
- 试验中：同一套写法换成 SVG 宿主，动效是建在 GSAP 上的 `Motion`、`Draw`，见下面的 [SVG](#svg试验)

```jsx
import { createRoot, useState } from 'qi3d';
import { Studio, Box, OrbitControls } from 'qi3d/kit';

function Crate(props) {
  const [on, setOn] = useState(false);
  return <Box {...props} color={on ? '#e5482d' : '#d9d4c7'} onClick={() => setOn(!on)} />;
}

createRoot(document.body).render(
  <Studio background="#f2efe8">
    <OrbitControls />
    <Crate position={[-1, 0.5, 0]} />
    <Crate position={[1, 0.5, 0]} />
  </Studio>,
);
```

## 跑起来

```bash
npm install
npm run dev        # 边改边看示例：http://localhost:5321/dist/
npm test           # 单元测试（Node 里跑，不需要浏览器）
npm run typecheck  # 类型检查：源码 + 编出来的类型声明自查 + 全部示例
npm run build      # 把源码编成 lib/，再把示例打成静态站点 dist/（压缩过的）
npm run bench      # 新旧两版并排量一遍，结果写进 bench/RESULTS.md
```

示例的源码在 `examples/`，构建产物在 `dist/`，两边不混：`examples/` 里只有手写的文件，`dist/` 是照它生成的整个站点（每个 `main.tsx` 打成 `main.js`，页面、样式、模型、贴图原样拷到同一个位置），不进 git，随时可以删了重打。要看效果就开 `npm run dev`；`npm run build` 之后的 `dist/` 用任何静态服务都能看，服务要开在仓库根上、从 `/dist/` 进（"不用构建"那一页的 import map 直接指到 `lib/` 和 `node_modules/`；`lib/` 是源码编出来的 JS，`npm run dev`、`npm run build` 都会先编）。因为用的是 ES 模块，直接双击 `index.html` 打不开。

示例有：你好方块、小镇、积木、角色、不用构建、机械蜻蜓（七十来个零件的爆炸图，废土做旧，贴图全部用画布现画）、任务沙盘（桌上的 3D 看板，拖木块换托盘，数据存在浏览器本地）、流程工坊（纸模做的流程工具：一步一座纸屋，能运行、暂停、单步，到关口放行或打回）、画风图鉴（十三种画风各一个小场景，三维、2.5D、二维都有）、叠纸（SVG 示例，七张纸片点哪张哪张翻到最上面）、拼砌（带凸点的拼插积木，一份数组一块块搭成小屋）、黏土（手捏的小花园，一格一格动的定格动画，点哪样捏哪样）。每个示例一个目录（`examples/01-hello/` 到 `10-svg/`）：页面是 `index.html`，代码是 TSX，入口是 `main.tsx`；任务沙盘和流程工坊各多一个 `model.ts` 放不碰 3D 的数据逻辑，方便单独测。

十个示例是同一种写法：

- **页面整个是组件**。`index.html` 里只有一个 `<div id="app">`；`main.tsx` 是页面的组件树（`qi3d/dom`），3D 画面是树里的一个 `<Canvas>`（叠纸是一个 `<svg>`），标题、按钮、面板是它旁边的组件（示例共用的那几个在 `examples/ui.tsx`）。没有手写的 `getElementById`、`addEventListener`。不用构建的那一页（05）也一样，只是用 `tags` 代替 JSX。
- **简单组件各管一件事**，只认属性，自己的状态自己记（指针是不是停在上面、有没有被点大）：`02-town/parts.tsx` 的 `<House>`、`<Forest>`、`<Car>`，`03-builder/bricks.tsx` 的 `<Brick>`、`<Ground>`、`<Ghost>`，`06-dragonfly/parts.tsx` 的 `<Part>`、`<Gear>`、`<Flap>`，`07-board/parts.tsx` 的 `<Block>`、`<Tray>`，`10-svg/parts.tsx` 的 `<Paper>`。
- **复杂场景是它们拼出来的**。拼的那一层可以有自己的状态（`<Site>` 记着指针指着哪一格），跨组件的数据从 store 读：`02-town/town.tsx`、`03-builder/bricks.tsx` 的 `<Site>`、`04-model/troupe.tsx` 的 `<Stage>`、`06-dragonfly/dragonfly.tsx`、`07-board/board.tsx`、`08-flow/yard.tsx`、`10-svg/desk.tsx`。
- **跨组件的数据放 store**（`store.ts`；画风图鉴的是 `host/game.ts`）：页面上的按钮写它，3D 里的组件读它。要存到浏览器本地的，在 store 的动作里存。
- **内容是数据**（`02-town/data.ts`：有哪些房子、几辆车、树林种在哪）。换一份数据就是另一个场景，组件不用动。

`test/examples.test.js` 守着这几条。

流程工坊的零件在 `08-flow/parts.tsx`（纸屋 `<Station>`、稿车 `<Cart>`、立牌，都只认属性），`yard.tsx` 照 store 里的流程把它们拼成一条路，`hud.tsx` 是页面上的控件；纸、折页、光和镜头都是 `qi3d/paper` 的组件。流程的步骤写在 `08-flow/model.ts` 的 `STEPS` 里，改它就换一条流程（一条路最多排 8 站）；每一步现在是按秒数计时模拟的，没有接真实任务。

画风图鉴的画风、配色和小场景出自 [Game-Anything](https://github.com/HKUDS/Game-Anything)（HKUDS，MIT）的风格包，原版直接调 three.js 或画布，这里改写成 qi3d 组件；模型和贴图是 Kenney 的 CC0 素材。公用的舞台、每个画风一个文件、许可和素材来源见 `examples/09-styles/README.md`。原版的显示字体和音效没带过来。

### 在自己的项目里用

还没有发布到 npm，先按本地包引用：在 qi3d 目录里 `npm install`（会把 TypeScript 源码编成 `lib/`，包的入口指在那里），再到自己的项目里 `npm install /path/to/qi3d`。让 JSX 走它的运行时：

| 工具 | 配置 |
| --- | --- |
| esbuild | `--jsx=automatic --jsx-import-source=qi3d` |
| Vite | `esbuild: { jsx: 'automatic', jsxImportSource: 'qi3d' }` |
| TypeScript | `"jsx": "react-jsx", "jsxImportSource": "qi3d"` |

不想要构建步骤：用 import map 指到源码，用 `h()` 或 `tags` 写（见 `examples/05-no-build/index.html`）。

```js
import { createRoot, tags } from 'qi3d';
const { mesh, boxGeometry, meshNormalMaterial } = tags;
createRoot(document.body).render(mesh({ position: [0, 1, 0] }, boxGeometry(), meshNormalMaterial()));
```

## 元素就是 three 对象

标签名是 three 类名的小驼峰：`<mesh>` → `new THREE.Mesh()`，`<boxGeometry>` → `new THREE.BoxGeometry()`。

```jsx
<mesh position={[0, 1, 0]} rotation-x={Math.PI / 2} scale={2} castShadow>
  <sphereGeometry args={[0.5, 32, 16]} />
  <meshStandardMaterial color="tomato" roughness={0.3} />
</mesh>
```

| 写法 | 含义 |
| --- | --- |
| 普通属性 | 直接设到对象上：`castShadow`、`intensity={2}`、`name="a"` |
| 向量、颜色、欧拉角 | 可以给数组、单个数或颜色字符串，原地 `set`，不换引用：`position={[1, 2, 3]}`、`scale={2}`、`color="#f00"`。数组内容没变就不会重写，所以重渲染不会盖掉 `useFrame` 或相机控制改出来的值 |
| 短横线 | 直达嵌套属性：`position-x={1}`、`shadow-mapSize={[2048, 2048]}`、`shadow-camera-far={50}` |
| `args` | 构造函数参数。**变了会重建对象**（连同子树重新挂载），常变的量别放这里 |
| `attach` | 挂到父对象的哪个属性上。几何、材质、雾会自动判断；其余的写出来：`<color attach="background" args={['#111']} />`。也可以给函数 `(parent, self) => 清理函数` |
| `ref` | 拿到 three 对象本身：`{ current }` 或回调 |
| `dispose={null}` | 卸载时不要自动 `dispose()`（默认会） |
| `<primitive object={obj} />` | 把现成的 three 对象放进树里，不会被自动释放 |
| 拿掉某个属性 | 回到该类的默认值 |

three 之外的类先注册再用：

```js
import { extend } from 'qi3d';
extend({ MyShaderMaterial });   // 之后可以写 <myShaderMaterial />
```

## 组件与 hooks

组件是返回元素的函数。和 React 同名同义的有：

`useState` `useReducer` `useRef` `useMemo` `useCallback` `useEffect` `useLayoutEffect` `createContext` / `useContext` `memo` `Fragment` `Suspense` `createPortal`

列表要给 `key`；状态更新按微任务合批；`ref` 是普通 prop（同 React 19）。

为 3D 多出来的：

```jsx
import { useFrame, useThree } from 'qi3d';

function Spinner() {
  const ref = useRef();
  useFrame((state, delta) => { ref.current.rotation.y += delta; });   // 每帧
  const camera = useThree((s) => s.camera);                            // 渲染根的状态
  return <mesh ref={ref}>…</mesh>;
}
```

`useThree()` 返回 `{ gl, scene, camera, canvas, size, clock, pointer, raycaster, invalidate, advance, set }`。
`useFrame(fn, priority)` 的 `priority > 0` 表示你接管渲染（自己调 `gl.render`，用于后期处理）。

**每帧都在变的量不要放进 state**——在 `useFrame` 里直接改 ref 指向的对象。state 用于"场景结构或外观要变"的时候。

### 全局状态

```js
import { createStore } from 'qi3d';

const useGame = createStore((set, get) => ({
  score: 0,
  add: () => set((s) => ({ score: s.score + 1 })),
}));

const score = useGame((s) => s.score);   // 组件里：选中的值变了才重渲染
useGame.getState().add();                // 组件外也能读写
useGame.subscribe((s) => { … });         // 页面上的普通 DOM 可以订阅同一份状态
```

很多组件各自问"选中的是不是我"时，用 `is`：

```js
const on = useList.is('selected', id);   // 等于 useList((s) => s.selected === id)，但只在"是 / 不是"翻转时才叫醒这个组件
```

用选择函数的话，每次状态变化要把每个组件的函数都跑一遍；`is` 按字段和值登记，换选中项只找到变了的那两个组件，和总数无关（一万行里换选中项：0.8 ms → 0.003 ms）。只认状态的顶层字段。

### 大场景怎么写才快

- **几何和材质共用**：建一次，用属性传给每个网格（`<mesh geometry={box} material={paint} />`）。写成子元素（`<mesh><boxGeometry /></mesh>`）是每个网格各建一份，一万个要多花四倍时间，这些时间都在 three 建几何上
- **同一个形体成百上千份用 `<Instances>`**：一万个实例挂载约 1.6 ms，一万个组件各出一个网格约 23 ms（three 自己建一万个网格就要 15 ms）
- **很多组件问"选中的是不是我"用 `store.is`**（见上）
- **每帧都在变的量不进 state**，在 `useFrame` 里直接改对象

各项的实测数字在 [bench/RESULTS.md](bench/RESULTS.md)。

## 事件

带事件属性的对象才参与射线检测：

`onClick` `onDoubleClick` `onContextMenu` `onWheel` `onPointerDown` `onPointerUp` `onPointerMove` `onPointerOver` / `onPointerEnter` `onPointerOut` / `onPointerLeave` `onPointerMissed`

```jsx
<mesh onClick={(e) => { e.stopPropagation(); console.log(e.point, e.face.normal, e.instanceId); }} />
```

- 事件对象带着 three 的命中信息（`point`、`distance`、`face`、`uv`、`instanceId`、`object`），外加 `eventObject`（处理函数所在的对象）和 `nativeEvent`
- 沿 three 的 parent 链冒泡，所以可以把处理函数写在 `<group>` 上
- `stopPropagation()` 同时挡住父级和**后面被射线穿到的对象**；没有事件的对象不遮挡
- 悬停先出后进（从 A 移到 B：先 A 的 `onPointerOut`，再 B 的 `onPointerOver`）；实例化网格按实例区分
- 拖动超过 5 像素后松手不算点击（转相机时不会误触）
- 监听器是 passive 的；要拦浏览器默认行为（右键菜单）请自己在 canvas 上加监听

## 加载资源

没加载完的组件会"挂起"，由最近的 `<Suspense>` 显示 `fallback`；出错由 `<ErrorBoundary>` 接住。

```jsx
import { Suspense, ErrorBoundary, useLoader } from 'qi3d';
import { Model, useTexture } from 'qi3d/kit';

<ErrorBoundary fallback={(err, reset) => <Label text={err.message} onClick={reset} />}>
  <Suspense fallback={<Box wireframe />}>
    <Model src="robot.glb" animation="Walk" />
  </Suspense>
</ErrorBoundary>
```

- `useLoader(Loader, url)` 适用于任何 three 加载器，结果按 (加载器, url) 缓存；`useLoader.preload(...)` 预加载
- `suspend(key, asyncFn)` 是通用版本，任何异步数据都能用
- 挂起期间内容子树**保留状态**，只是从场景上摘下来；同一个边界里的多个资源并行加载
- 边界里的 `useEffect` 等内容真正上场后才执行（那时 ref 都已就位）
- 没写 `<Suspense>` 时由根兜底（加载完之前什么都不显示）

## createRoot

```js
const root = createRoot(target, options);
root.render(<App />);
root.unmount();
```

`target` 可以是容器元素（自动创建铺满它的 canvas）、现成的 canvas，或者**一个 three 对象**——这时不创建渲染器，只管理场景图，用来嵌进已有的 three 应用，或者在 Node 里做测试（`root.state.advance(dt)` 手动推进）。

| 选项 | 说明 |
| --- | --- |
| `camera` | 相机属性 `{ position, fov, … }`，或现成的相机实例。默认透视相机，位于 `[0, 0, 5]` |
| `orthographic` | 默认相机用正交 |
| `shadows` | 打开阴影（`<Studio>` 会自动打开） |
| `frameloop` | `'always'`（默认，每帧都画）、`'demand'`（有变化才画，省电）、`'never'`（自己调 `advance`） |
| `dpr` | 像素比，或 `[最小, 最大]`，默认 `[1, 2]` |
| `gl` | `WebGLRenderer` 参数、渲染器实例，或 `(canvas) => 渲染器` |
| `flat` | 关掉色调映射。默认用 Neutral：写什么颜色看到的就是什么颜色 |
| `onCreated(state)` / `onPointerMissed(e)` | 回调 |

调试：`document.querySelector('canvas').__qi3d` 就是根状态。

## kit

```js
import { … } from 'qi3d/kit';
```

| | |
| --- | --- |
| `Studio` | 一套布光（天光 + 带阴影的主光 + 补光 + 环境反射），可选 `background`、`ground`（颜色 / `false` / `'shadow'` 只显示阴影的透明地面）、`fog`、`intensity`、`sun`、`size` |
| `Environment` | 不需要贴图文件的环境反射 |
| `Camera` | 声明式相机，默认接管渲染；`lookAt={[x, y, z]}`、`orthographic` |
| `OrbitControls` | 环绕相机，其余属性原样落到 three 的 OrbitControls 上 |
| `Box` `Sphere` `Plane` `Circle` `Ring` `Cylinder` `Cone` `Capsule` `Torus` `TorusKnot` `Icosahedron` | 一行一个形体。材质属性（`color`、`roughness`、`emissive`…）和网格属性混着写；`material` 可以换成自己的 |
| `Model` | 加载 GLB/GLTF；每个实例是独立克隆；`animation="片段名"` 播放并自动交叉淡化 |
| `useGLTF` `useTexture` | 对应的 hooks |
| `Motion` | 声明目标位置/旋转/缩放，过程自动平滑；`initial` 指定入场起点 |
| `Float` `Spin` | 漂浮、自转 |
| `Label` | 场景里的文字（canvas 贴图，不需要字体文件），默认面向相机 |
| `Html` | 跟着 3D 位置走的网页元素。里面直接写页面组件（由 `qi3d/dom` 渲染），或者用 `text` 给一行字 |
| `Instances` | 同一形体成百上千份、一次绘制；`items={[{ position, rotation, scale, color }]}`。items 换了只重写换了对象的那几项：要改一项就给它一个新对象，原地改不算 |
| `useHover` `useCursor` `useKeyboard` | 输入小工具 |

## 纸模

`qi3d/paper`：立体书式的小世界。印好的卡片接在折线上，从印好的纸面上立起来，影子是软的、带颜色，一只长焦镜头从上往下看，只有一条带子是清楚的。只依赖 three 和 qi3d。

```jsx
import { PaperStage, PaperCamera, PaperLights, Lens, Ground, Popup, Card, drawnPiece, draw2 } from 'qi3d/paper';

// 一件东西 = [轮廓, 怎么印]。轮廓从画里描出来：每次填色是一层剪纸
const [outline, paint] = drawnPiece((g, ink) => {
  g.fillStyle = ink('#6a4a36'); draw2.rect(g, -0.2, 0, 0.4, 2);
  g.fillStyle = ink('#7f946a'); draw2.ell(g, 0, 3, 1.6, 1.4);
}, { w: 4, h: 5 });

function Scene({ up }) {
  return (
    <PaperStage stock="#f2eee4" ground="#dcdad5">
      <PaperCamera pitch={47} dist={40} target={[0, 1, 0]} />
      <PaperLights />
      <Lens focus={[0, 1, 0]} />
      <Ground bounds={{ x0: -30, x1: 30, z0: -30, z1: 20 }} />
      <Popup x={0} z={0} open={up} height={5} sway={0.5}>
        <Card outline={outline} paint={paint} />
      </Popup>
    </PaperStage>
  );
}
```

| | |
| --- | --- |
| `PaperStage` | 台子：备一张纸（`stock` 纸色、`ground` 底色），把影子切到纸模用的那种，管纸声（`sound`）。别的都放在它里面 |
| `PaperCamera` | 长焦、俯视的机位：`pitch` `dist` `target`；`fit` 窄窗口时拉远而不是裁两边；`drag` 可以拖着稍微转 |
| `PaperLights` | 侧上方的主光（带影子）、正面补光、天光；`leak` 是影子里透出来的颜色 |
| `Lens` | 微距镜头：`focus` 是必须清楚的点，`ease` 是它变了以后挪过去多快；其余是景深、调色、薄雾、暗角 |
| `Ground` | 印好的地面：`draw(tools)` 往一整张纸上印，`tools` 里有水渍、撕边的色块、沿路的带子、成片的小记号 |
| `Popup` | 折页：`open` 说立着还是躺着，过程（过冲、颤两下、合上时的一小拍）是纸自己的；`delay` `sway` `rest` `hide` |
| `useFold(fn)` | 跟着所在折页的开合走，`fn(p)`，p 从 0 到 1 |
| `Card` | 一张卡：`outline` + `paint`，有纸的厚度和剪口；`back` `folds` `edge` `soft` `glow` 管怎么印 |
| `Cross` | 十字插（树、路障）：两片交叉，跟着折页张开 |
| `BoxFold` | 盒式折的小屋：正墙、山墙、两坡屋顶，`children` 立在屋脊上 |
| `usePrint` | 印一次给很多张卡用：`<Card outline={o} print={shared} />` |
| `Fallers` `Puffs` `CloudShadows` | 落叶（雪、花瓣、纸屑）、烟、云影 |
| `drawnPiece` `draw2` `shape` `fillLeaf` `fillLimb` `pathLine` `rng` `shade` `mix` `rgba` | 画印刷用的小工具 |

`outline`、`paint`、`draw` 要是稳定的引用（模块里的常量或 `useMemo`），换一个就重印一遍。印刷要有画布，所以只能在浏览器里出图；没有画布的环境里卡片是素色的，结构和折页照常。

画法（印刷、着色器、弹簧、纸声）来自 papercraft 技能（作者 xikhar，MIT），哪个文件搬了什么、哪些没搬，见 `src/paper/NOTICE.md`。完整的例子是 `examples/08-flow/`。

## 积木

`qi3d/bricks`：带凸点的拼插积木。一块积木是一条数据，一堆积木是一个数组；数组的顺序就是搭的顺序。

```tsx
import { Bricks, clack } from 'qi3d/bricks';
import type { Brick } from 'qi3d/bricks';

const wall: Brick[] = [
  { size: [2, 4], at: [0, 0, 0], color: '#c8382c' },              // 2×4 的砖，放在第 0 层
  { size: [2, 4], at: [0, 3, 2], color: '#f3efe4' },              // 压在上面，错开两颗（一块砖高 3 层）
  { size: [2, 2], at: [0, 6, 2], color: '#2c6bd1', kind: 'plate' }, // 薄板，高 1 层
];

<Studio>
  <Bricks bricks={wall} built={n} onPlace={(b) => clack(b.size[0] * b.size[1])} />
</Studio>
```

- **单位**：`size` 是占几颗凸点（沿 x、沿 z）；`at` 是最靠 -x、-z 的那颗凸点在第几格，中间那个数是第几层薄板。相邻两颗凸点的间距是 1 个单位，一层薄板高 `PLATE`（0.4），一块砖高 3 层。
- **`kind`**：`'brick'` 砖（默认）、`'plate'` 薄板、`'tile'` 光面板（没有凸点）。
- **`built`**：现在该有前几块。变多，新的那些一块接一块落下来，越落越快，到位就停死；变少，多出来的直接拿走。不给就是全部摆好。挂载时就该在的直接摆好，不演。
- **`onPlace(brick)`**：一块扣上的那一刻。`clack(凸点数)` 是那一声"咔哒"，块越大声音越低；浏览器要等人点过页面才让出声。
- `interval`（相邻两块隔几秒落）、`fall`（一块落多久）、`drop`（从多高落）管节奏。
- 同一种形的块合成一次实例化绘制（底下是 kit 的 `<Instances>`），几千块也只是十来次绘制；落定以后不再要帧。
- 亮面塑料要有东西可映：放在 `<Studio>` 里（它带环境反射），或者自己加 `<Environment>`。
- `brickGeometry(w, d, layers, studs)` 是单独一块的几何，想自己摆一块（比如手里拿着的那块）可以直接用。

只做通用的凸点积木，不带任何品牌的字标、人仔和套装。块的底面是实心的（没有空腔和管子），目前只有方块，没有斜面和圆件。完整的例子是 `examples/11-bricks/`：`model.ts` 是小屋的图纸，墙是按"一皮一皮、转角错缝"算出来的。

## 黏土

`qi3d/clay`：手捏的黏土。三种捏法各是一个零件，东西是它们拼出来的；套一层 `<StopMotion>` 就一格一格地动。

```tsx
import { Ball, Roll, Slab, StopMotion, usePoke, useStop } from 'qi3d/clay';

function Mushroom() {
  const [squash, poke] = usePoke();           // 捏一下：压扁了再弹回来
  return (
    <group scale={squash} onClick={poke}>
      <Roll path={[[0, 0, 0], [0, 1, 0]]} radius={[0.3, 0.22]} color="#f7efe1" />   {/* 柄：一头粗一头细的条 */}
      <Ball size={[1.5, 0.95, 1.5]} position={[0, 1, 0]} color="#e2483d" />         {/* 伞：压扁一点的团 */}
    </group>
  );
}

<Studio>
  <StopMotion fps={12}>
    <Slab size={[8, 0.6, 6]} position={[0, -0.3, 0]} color="#8cc152" />             {/* 垫在底下的板 */}
    <Mushroom />
  </StopMotion>
</Studio>
```

| | |
|---|---|
| `Ball` | 揉出来的一团。`size`：直径，或者三个方向各自的直径（球、蛋、扁豆、花瓣） |
| `Slab` | 压出来的一块板：面是平的，边是圆的。`size`：宽、厚、深；`round` 边倒多圆；`corner` 从上往下看有多方（2 椭圆，默认 5 圆角矩形） |
| `Roll` | 搓出来的一条。`path`：从一头的尖到另一头的尖经过的点（两个点是直的，更多就顺着弯）；`radius` 给两个数是一头粗一头细 |
| `StopMotion` | 定格：里面的东西按 `fps` 一格一格动（12 是"一拍二"，24 是"一拍一"，60 就顺了）。`boil`（默认开）：每一格指纹换一遍、位置差一点点，像手重新摆过；`paused` 停在这一格 |
| `useStop()` | `{ frame, time, boil }`：现在是第几格、这一格是第几秒。照 `time` 算姿势，动作就是一格一格的 |
| `usePoke(depth)` | `[scale, poke]`：捏一下压扁再弹回来，体积不变。要在 `<StopMotion>` 里 |
| `ballGeometry` `slabGeometry` `rollGeometry` `clayMaterial` | 单独要几何和材质时用 |

- **零件共有的属性**：`color`、`seed`（同一个数捏出来一模一样，换一个数就是另一块）、`lumps`（揉得多不平，0 光溜溜，1 是手捏的样子），其余的（`position`、`rotation`、事件）和 `<group>` 一样。
- **单位**：1 大约是一个指节宽。起伏、指坑、指纹的大小跟着手走，不跟着东西的大小走：大东西上坑多，小东西上几乎没有。所以大小写进 `size` / `radius`，别用 `scale` 放大（指纹会跟着变大）。
- **指纹**不用贴图文件，也不用展 UV：一张画布现画的图从三个方向贴上去，什么形状都没有接缝。没有画布的环境里（Node）表面是平的。
- `Roll` 的 `path` 每变一次就重搓一遍，拿它做"弯一弯"的动作正合适（蜗牛的眼柄、花茎）；几十根没问题，成百上千根别这么用。
- 黏土不反光，靠边上那一圈绒绒的亮：放在 `<Studio>` 里，或者自己布光时留一盏逆光。

完整的例子是 `examples/12-clay/`：`parts.tsx` 里蜗牛、蘑菇、树、花各是一个只认属性的组件，`garden.tsx` 照 `data.ts` 把它们摆到板上。

## 页面

`qi3d/dom`：第三个宿主，标签就是 HTML 的标签。它和 3D、SVG 用的是同一个协调器、同一套 hooks 和 store，所以一个应用可以从头到尾都是组件：3D 画面、按钮、面板，都由同一份数据驱动。

```tsx
/** @jsxImportSource qi3d/dom */
import { Canvas, createStore } from 'qi3d';
import { createRoot } from 'qi3d/dom';
import { Scene } from './scene.tsx'; // 这个文件里写的是 <mesh>、<Studio> 这些

const useWorld = createStore((set) => ({ night: false, toggle: () => set((s) => ({ night: !s.night })) }));

function NightButton() {
  const night = useWorld((s) => s.night);
  return <button aria-pressed={night} onClick={useWorld((s) => s.toggle)}>{night ? '夜' : '昼'}</button>;
}

createRoot(document.getElementById('app')!).render(
  <>
    <Canvas class="stage" camera={{ position: [10, 9, 13], fov: 36 }}><Scene /></Canvas>
    <NightButton />
  </>,
);
```

- **`<Canvas>`**（从 `qi3d` 引）：它自己是一个 `<div>`，大小由 `class` / `style` 定；`children` 画在里面的 three 渲染根上。其余属性就是 `createRoot` 的选项，只在建的时候读一次（`onPointerMissed` 随时可以换）
- **两棵树之间**：共用同一个调度器和同一批 store；context 不跨过 `<Canvas>`，要跨的数据放 store
- **一个文件用哪个宿主**由 `jsxImportSource` 决定，所以写 `<div>` 的文件和写 `<mesh>` 的文件是分开的；组件可以跨文件互相用
- **文字**：字符串和数字是文本节点，可以和元素混着写（`<p>共 <b>{n}</b> 块</p>`）
- **表单控件**：`value`、`checked`、`selected` 写的是控件现在的值，每次渲染都会对回状态；`<select value>` 等选项都在了才选
- **事件**是浏览器原生的：`onChange` 在输入框上是失焦或回车才来，要每敲一下都来用 `onInput`
- `<svg>` 可以直接写在里面；`class` 和 `className` 都行

## SVG（试验）

同一套协调器、hooks 和 store，宿主从 three 对象换成 SVG 节点。入口是 `qi3d/svg`，它不引 three 也不引别的库；动效在 `qi3d/svg/kit`，建在 [GSAP](https://gsap.com) 上。gsap 是可选的 peer 依赖，用到 kit 时自己装：`npm install gsap`。

```tsx
/** @jsxImportSource qi3d/svg */
import { createRoot, useState } from 'qi3d/svg';
import { Motion, useHover } from 'qi3d/svg/kit';

function Dot() {
  const [on, setOn] = useState(false);
  const [hot, hover] = useHover();
  return (
    <Motion x={on ? 150 : 50} y={100} scale={hot ? 1.2 : 1} ease="back.out(2)" onClick={() => setOn(!on)} {...hover}>
      <circle r={30} fill="#e5482d" />
    </Motion>
  );
}

createRoot(document.body).render(<svg viewBox={[0, 0, 200, 200]}><Dot /></svg>);
```

- **标签就是 SVG 的标签**，属性原样写到元素上：`stroke-width`、`viewBox`、`aria-label`。数组用逗号连起来，`null` / `false` 是去掉这个属性，`style` 可以写对象
- **事件是浏览器原生事件**：`on` 开头的属性接成监听（`onPointerDown` → `pointerdown`），冒泡、键盘、焦点都照 DOM 的来
- **兄弟先后就是叠放次序**：带 `key` 的列表换了顺序，节点跟着挪，不重建，焦点也留着
- **一个文件用哪个宿主由 `jsxImportSource` 决定**：整个项目设成 `qi3d/svg`，或者像上面那样在文件第一行写注释。hooks 和 store 从哪个入口引都是同一份
- 还没有的：`useFrame`、文字和元素混排（要混排就把文字包进 `<tspan>`）

`qi3d/svg/kit` 里的东西，写法照 3D 的 kit：声明目标，过程自动补。

| | |
|---|---|
| `Motion` | 一个 `<g>`：`x` `y` `rotation`（度）`scale` `opacity` 一变，就从当前的样子补过去；`duration` `ease` `delay` 说怎么补，`initial` 指定入场起点。几样属性要不同的节奏，就一层套一层 |
| `Draw` | 描线：`progress` 0 是没画、1 是画完，变了就补过去；`tag` 是 `path`、`circle`、`rect` 这些能描边的图形，`initial={0}` 让它一出场画一遍 |
| `useMotion(ref, target, options)` | 上面两个底下的 hook：让任意元素跟着 `target` 走，`target` 里是 GSAP 认识的属性（`attr: { r: 30 }` 也行） |
| `useHover` | `const [hovered, bind] = useHover()` |
| `useGsap(setup, deps)` | 上面这些不够用时直接写 GSAP（时间线、stagger、插件）：挂载后跑 `setup`，`deps` 变了再跑一次，它建的补间在组件卸载时一起撤销 |

交给动效去动的属性，JSX 里不要再写；重渲染只写变了的属性，所以两边不会互相盖。系统设了"减少动态效果"时，`Motion`、`Draw`、`useMotion` 不做过渡，直接到位。

示例是 `examples/10-svg/`：`parts.tsx` 的 `<Paper>` 是一张纸片（只认属性，样式自带，只依赖 `qi3d/svg` 的 kit，可以整个搬走用），`desk.tsx` 照 `data.ts` 的内容和 store 里的顺序把它们摆成一桌，`main.tsx` 是页面（`qi3d/dom`，里面的 `<svg>` 直接写 SVG 标签）。里面没有一行直接调 GSAP 的代码。GSAP 用的是它自己的许可（免费，但不是 MIT，见 <https://gsap.com/standard-license>）；源码只通过 npm 依赖它，构建出来的 `dist/` 里会打包进一份。

## 和 React 不一样的地方（已知取舍）

- **没有并发渲染**：更新同步完成，没有 `startTransition`、时间切片
- **副作用同步执行**：`useEffect` 在场景图改完后立刻跑，和 `useLayoutEffect` 等价。顺序同 React：子组件先于父组件，先跑完清理再跑新的副作用
- **3D 里不维护兄弟顺序**：three 里子对象顺序基本不影响结果，需要严格绘制顺序时用 `renderOrder`（SVG 宿主是维护的）
- **属性没变的子组件不跟着父组件重渲染**：属性逐项相同（按引用比，数组看内容）、自己的状态和读的 context / store 也没变，这个组件就不再跑一遍。React 要包 `memo` 才这样，这里是默认的。所以别原地改传下去的对象再指望子组件更新：换一个新对象。`memo` 留着，用来按自己的规矩比（比如只看 `id`）
- **`useFrame` 的回调里卸掉的组件，这一帧不再跑它的回调**；这一帧里新挂的下一帧才跑
- **写在属性里的 `geometry` / `material` 直接交给构造函数**（`mesh`、`skinnedMesh`、`line`、`lineSegments`、`lineLoop`、`points`），不先建一份默认的再换掉；没写的照旧由 three 各建一份默认的
- **`args` 变化会重新挂载整棵子树**，子组件状态会丢。`args` 逐项按引用比较，里面放对象（几何、向量）时要用 `useMemo` 或模块级常量保持同一个引用
- **`<ErrorBoundary>` 出错后内容子树会被卸载**（`<Suspense>` 不会）
- 不支持类组件；3D 树里的页面内容要包在 `<Html>` 里（它里面是另一棵 `qi3d/dom` 的树，context 不跨过去，要带的数据走属性或 store）
- 源码是 TypeScript，类型声明是编出来的，覆盖公开 API 和全部 three 标签；`extend` 注册的自定义标签属性是 `any`

## 目录

```
src/              源码（TypeScript，只用能直接剥掉的类型写法，Node 不用编就能跑）
  types.ts        三个入口共用的类型：元素、组件、ref，协调器和宿主之间的约定
  common.ts       三个入口都导出的那部分（元素、协调器、hooks、store），公共接口只在这里列一次
  element.ts      元素（h / jsx / tags）
  reconciler.ts   协调器：元素树 → 实例树 → 宿主对象；不认识具体宿主，由根带进来
  hooks.ts        hooks、context、memo、资源挂起
  store.ts        createStore
  host.ts         three 宿主：属性如何落到 three 对象上（args / attach / 短横线 / 默认值）
  elements.ts     three 入口的类型：标签的属性、指针事件、渲染根
  three-hooks.ts  只有 three 入口才有的 hooks：useThree / useFrame / useLoader
  events.ts       射线拾取与冒泡
  root.ts         createRoot：渲染器、相机、帧循环、尺寸
  page-root.ts    SVG 和页面两个入口共用的渲染根
  kit/            现成组件
  paper/          纸模：台子、折页、卡片、镜头、生气；印刷和纸声的算法在 print.ts、sound.ts
  bricks/         拼插积木：geometry.ts（块形）、bricks.ts（<Bricks>：分组、落块）、sound.ts（咔哒声）
  clay/           黏土：geometry.ts（团、板、条和揉出来的起伏）、material.ts（指纹和哑光的面）、clay.ts（零件、定格、捏一下）
  dom/            页面入口：host.ts（DOM 宿主，写属性的规矩借 svg/host.ts 的）、root.ts（createRoot）
  canvas.ts       <Canvas>：页面树里的一块 3D 画面
  svg/            SVG 入口：host.ts（SVG 宿主）、root.ts（createRoot）；kit/ 是它的现成组件（Motion、Draw……），gsap 只在这里引用
lib/              src/ 编出来的 JS 和类型声明，包的入口指在这里（不进 git，npm install / npm run build:lib 生成）
bench/            性能基准：scenarios.ts 是场景，run.ts 跑一个版本，compare.ts 新旧并排出表（RESULTS.md；每个场景单独起一个进程量）
test/             单元测试（核心 + kit + 纸模 + 积木 + 黏土 + SVG + 页面 + JSX 编译 + 示例的写法 + 审查回归 + 为了快而改过的几条路）与类型自查
examples/         示例的源码：每个一个目录（index.html + main.tsx + 组件、store、数据各自的文件），共用 demo.css 和 ui.tsx
scripts/          examples.mjs：把 examples/ 构建到 dist/，带 --serve 是本地预览
dist/             构建产物（不进 git）
```
