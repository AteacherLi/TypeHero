# 开源参考与资源说明

项目保留开源资源及许可证以便追溯；主要游戏场景使用自制的程序化几何与材质。没有整体移植第三方游戏的账号、规则或项目代码。

## Kenney Starter Kit City Builder

- 仓库：https://github.com/KenneyNL/Starter-Kit-City-Builder
- 本次参考提交：4535092b740b378b700efd9df9e27a631815b84a
- 上游代码许可证：MIT。上游 README 明确说明附带 3D 模型、图片与声音资源使用 CC0。
- 历史版本曾加载小屋与树木 GLB。当前 public/world-kit.js 已改用程序化模型，不再运行时加载这些低模资源；原始文件和许可证仍保存在 public/assets/kenney。
- 新版环境与农场建筑由程序化网格重建，包含分层瓦顶、窗框、门廊、风车、木桥、围栏、溪流、种植床和分阶段作物。农场使用 Three.js 正交镜头，DOM 地块按钮随镜头投影。
- 当前主要场景采用统一的暖亮材质与更细致的几何造型。
- 许可证与来源文件：public/assets/kenney/LICENSE.md、ATTRIBUTION.md。

## Three.js

- 仓库：https://github.com/mrdoob/three.js
- 本地运行版本：r187。
- 许可证：MIT，见 public/vendor/THREE-LICENSE.txt。
- 本地保留 GLTFLoader、BufferGeometryUtils、SkeletonUtils 等离线资源；模型、贴图和加载器均不依赖 CDN。

## 阅读参考（未复制其代码或美术）

- Bruno Simon Folio 2025：https://github.com/brunosimon/folio-2025 。阅读了其游戏循环、场景更新与资源打包说明，用于复核场景、镜头、界面边界。
- Monkeytype：https://github.com/monkeytypegame/monkeytype 。检索了其练习界面方向和 GPL-3.0 许可证；本项目未复制其代码、字体或组件。练习输入引擎继续使用本项目实现。

查询与下载日期：2026-12-11。来源检查记录位于 artifacts/platform31。

## Noto Sans SC Variable

Google Inc. · SIL Open Font License 1.1. Offline WOFF2 subsets and Unicode ranges from @fontsource-variable/noto-sans-sc 5.3.2; license: public/fonts/OFL.txt.
