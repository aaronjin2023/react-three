# 砌 qi3d

基于 three.js、理念与 React 一致的声明式 3D 场景框架：**你描述场景应该是什么样，它负责把 three 对象改成那样。**

- 组件、props、状态、hooks、context、单向数据流，语义照 React
- three 的每个类直接就是一个标签，不用学另一套对象模型
- 自带 3D 需要的那几样：每帧回调、射线拾取事件、资源加载挂起
- `qi3d/kit`：布光、相机控制、形体、模型、文字、浮层、实例化、缓动，拿来就能搭
- 不依赖 React；运行时只依赖 three。核心约一千行，可以不经构建直接在浏览器里用
- 试验中：同一套写法换成 SVG 宿主，动效交给 GSAP，见下面的 [SVG](#svg试验)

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
npm run dev        # 示例：http://localhost:5321/examples/
npm test           # 单元测试（Node 里跑，不需要浏览器）
npm run typecheck  # 类型检查：类型声明自查 + 全部示例
npm run build      # 把示例打包成静态文件 examples/dist
```

示例在 `examples/`：你好方块、小镇、积木、角色、不用构建、机械蜻蜓（七十来个零件的爆炸图，废土做旧，贴图全部用画布现画）、任务沙盘（桌上的 3D 看板，拖木块换托盘，数据存在浏览器本地）、流程工坊（纸模做的流程工具：一步一座纸屋，能运行、暂停、单步，到关口放行或打回）、画风图鉴（十三种画风各一个小场景，三维、2.5D、二维都有）、叠纸（第一个 SVG 示例，七张纸片点哪张哪张翻到最上面）。每个示例一个目录（`examples/01-hello/` 到 `10-svg/`）：页面是 `index.html`，代码是 TSX，入口是 `main.tsx`；任务沙盘和流程工坊各多一个 `model.ts` 放不碰 3D 的数据逻辑，方便单独测。

流程工坊的纸张、折页、灯光和镜头用的是 papercraft 技能的渲染代码（作者 xikhar，MIT），原样放在 `examples/08-flow/papercraft/`；qi3d 挂在它的 three 场景里，管流程状态、状态到纸片的对应和点选。流程的步骤写在 `08-flow/model.ts` 的 `STEPS` 里，改它就换一条流程（一条路最多排 8 站）；每一步现在是按秒数计时模拟的，没有接真实任务。

画风图鉴的画风、配色和小场景出自 [Game-Anything](https://github.com/HKUDS/Game-Anything)（HKUDS，MIT）的风格包，原版直接调 three.js 或画布，这里改写成 qi3d 组件；模型和贴图是 Kenney 的 CC0 素材。公用的舞台、每个画风一个文件、许可和素材来源见 `examples/09-styles/README.md`。原版的显示字体和音效没带过来。

### 在自己的项目里用

还没有发布到 npm，先按本地包引用（`npm install /path/to/qi3d`，或把 `src/` 拷过去）。让 JSX 走它的运行时：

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
| `Html` | 跟着 3D 位置走的网页元素 |
| `Instances` | 同一形体成百上千份、一次绘制；`items={[{ position, rotation, scale, color }]}` |
| `useHover` `useCursor` `useKeyboard` | 输入小工具 |

## SVG（试验）

同一套协调器、hooks 和 store，宿主从 three 对象换成 SVG 节点，动效交给 [GSAP](https://gsap.com)。入口是 `qi3d/svg`，它不引 three；3D 入口也不引 gsap。gsap 是可选的 peer 依赖，用 SVG 入口时自己装：`npm install gsap`。

```tsx
/** @jsxImportSource qi3d/svg */
import { gsap } from 'gsap';
import { createRoot, useGsap, useRef, useState } from 'qi3d/svg';

function Dot() {
  const ref = useRef<SVGCircleElement>(null!);
  const [on, setOn] = useState(false);
  useGsap(() => {
    gsap.to(ref.current, { attr: { r: on ? 60 : 30 }, ease: 'back.out(2)' });
  }, [on]);
  return <circle ref={ref} cx={100} cy={100} r={30} fill="#e5482d" onClick={() => setOn(!on)} />;
}

createRoot(document.body).render(<svg viewBox={[0, 0, 200, 200]}><Dot /></svg>);
```

- **标签就是 SVG 的标签**，属性原样写到元素上：`stroke-width`、`viewBox`、`aria-label`。数组用逗号连起来，`null` / `false` 是去掉这个属性，`style` 可以写对象
- **事件是浏览器原生事件**：`on` 开头的属性接成监听（`onPointerDown` → `pointerdown`），冒泡、键盘、焦点都照 DOM 的来
- **兄弟先后就是叠放次序**：带 `key` 的列表换了顺序，节点跟着挪，不重建，焦点也留着
- **`useGsap(setup, deps)`**：挂载后跑 `setup`，`deps` 变了再跑一次；它建的补间和时间线在组件卸载时一起撤销。交给 GSAP 动的属性（上面的 `r`）在 JSX 里只写起点，之后不要再用 props 改它。重渲染只写变了的属性，所以两边不会互相盖
- **一个文件用哪个宿主由 `jsxImportSource` 决定**：整个项目设成 `qi3d/svg`，或者像上面那样在文件第一行写注释。hooks 和 store 从哪个入口引都是同一份
- 还没有的：`kit`、`useFrame`、文字和元素混排（要混排就把文字包进 `<tspan>`）

示例是 `examples/10-svg/`。GSAP 用的是它自己的许可（免费，但不是 MIT，见 <https://gsap.com/standard-license>）；源码只通过 npm 依赖它，`examples/dist` 里打包进了一份。

## 和 React 不一样的地方（已知取舍）

- **没有并发渲染**：更新同步完成，没有 `startTransition`、时间切片
- **副作用同步执行**：`useEffect` 在场景图改完后立刻跑，和 `useLayoutEffect` 等价。顺序同 React：子组件先于父组件，先跑完清理再跑新的副作用
- **3D 里不维护兄弟顺序**：three 里子对象顺序基本不影响结果，需要严格绘制顺序时用 `renderOrder`（SVG 宿主是维护的）
- **`args` 变化会重新挂载整棵子树**，子组件状态会丢。`args` 逐项按引用比较，里面放对象（几何、向量）时要用 `useMemo` 或模块级常量保持同一个引用
- **`<ErrorBoundary>` 出错后内容子树会被卸载**（`<Suspense>` 不会）
- 不支持类组件；DOM 内容不能写进 3D 树里（用 `Html` 的 `text` / `element`）
- 类型声明覆盖公开 API 和全部 three 标签；`extend` 注册的自定义标签属性是 `any`

## 目录

```
src/
  element.js      元素（h / jsx / tags）
  reconciler.js   协调器：元素树 → 实例树 → 宿主对象；不认识具体宿主，由根带进来
  host.js         three 宿主：属性如何落到 three 对象上（args / attach / 短横线 / 默认值）
  hooks.js        hooks、context、memo、资源挂起
  events.js       射线拾取与冒泡
  root.js         createRoot：渲染器、相机、帧循环、尺寸
  store.js        createStore
  kit/            现成组件
  svg/            SVG 入口：host.js（SVG 宿主）、root.js（createRoot）、gsap.js（useGsap）
types/            类型声明（core 是两个入口共用的部分）
test/             单元测试（核心 + kit + SVG + JSX 编译 + 审查回归）与类型自查
examples/         示例：每个一个目录（index.html + main.tsx），共用 demo.css
```
