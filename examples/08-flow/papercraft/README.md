# papercraft（原样拷贝）

示例 08「流程工坊」用的纸模渲染：纸张材质、卡片、折页铰链、灯光、移轴镜头、纸声。

- 来源：papercraft 技能 v0.7.0，作者 xikhar，技能说明里标的许可是 MIT
- `harness.js` 来自它的 `assets/templates/popup-3d/`，`lib/` 来自 `assets/lib/`（没拷用不到的 `paper-music.js`）
- 文件没有改动。要升级就整份覆盖，不要在这里改

`scripts/examples.mjs` 里把 `papercraft` 这个名字指到本目录，所以 `harness.js` 里的 `papercraft/lib/...` 和示例里的引用都落在这儿，three 仍然只打包一份。
