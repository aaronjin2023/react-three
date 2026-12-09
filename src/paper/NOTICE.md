# qi3d/paper 里哪些是别人的

纸模这套东西的画法来自 **papercraft 技能 v0.7.0**（作者 xikhar，它的说明里标的许可是 MIT；技能本身没有附许可全文）。
组件这一层是新写的；下面这些文件里的算法和数值是从它搬过来、按这里的需要删改过的，每个文件头上也写了出处：

| 文件 | 来自 | 搬了什么 |
| --- | --- | --- |
| `print.ts` | `assets/lib/paperkit-2d.js` | 印刷：纸纹、轮廓、一层层剪纸的画法、剪口、从画里描轮廓。删掉了没用到的部分 |
| `sound.ts` | `assets/lib/paper-sound.js` | 纸声的合成。删掉了脚步声和离线渲染 |
| `material.ts` | `assets/lib/paperkit-3d.js` | 纸的光照（明暗交界、影子里的漏色、背光透亮）和软影的着色器片段 |
| `lens.ts` | `assets/lib/paperkit-3d.js` | 微距镜头的后期：景深、调色、接触阴影、薄雾、暗角、颗粒 |
| `motion.ts` | `assets/lib/paper-motion.js` | 翻折的弹簧、风里的晃动 |
| `card.ts`、`stage.ts`、`life.ts` | `paperkit-3d.js`、台架 `harness.js`、`paper-life.js` | 做法和数值（卡片怎么印、小屋怎么折、机位和布光、落叶和烟怎么动），代码是按组件重写的 |

没有搬的：地面的河与水、半张和四分之一的十字插、竖画面里把主体往上提、夜景的灯、会走路的主角、别的活物（鸟、鱼、萤火虫）、脚步声、配乐。
