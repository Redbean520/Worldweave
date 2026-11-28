# WF-001｜版本基线、结构重构与回归

| 阶段 | 状态 | 交付 |
|---|---|---|
| WF-001A | 用户已接受，86 文件本地基线已建立 | [源码审计、运行结果与备份](../audits/PROJECT_AUDIT.md) |
| WF-001B | 授权迁移已执行 | [实际目录、迁移及决策](../logs/WF-001B-001C.md) |
| WF-001C | 按授权执行回归 | [真实验收结果与缺口](../logs/WF-001B-001C.md) |

下文保留方案评审时的重构前目录与实施草案。执行后的路径和命令以项目 [README](../../README.md) 和上述开发日志为准。

## 当前目录树

下面列出工作区及关键目录。星球推演源码来自父目录，Git 根在 `game`。

```text
D:/AI-GAME/
├─ game/                         实际 Git 仓库
│  ├─ .git/  .gitignore  AGENTS.md
│  ├─ index.html  package*.json  tsconfig.json  vite.config.ts
│  ├─ planet-workspace.mjs  planet-workspace.d.mts
│  ├─ planet-ui/                 构建时注入的 HTML、CSS、交互脚本
│  ├─ src/                       React 入口、平台、目录与旧地图混放
│  │  ├─ natural/                旧自然引擎、投影、绘制与测试
│  │  └─ ui/                     首页、来源选择、通用控件
│  ├─ src-tauri/                 Rust 桌面壳、配置、图标与生成目录
│  ├─ vendor-atlas/  vendor-planet/
│  ├─ scripts/                   打包、验收、原生对话框辅助
│  ├─ examples/  evidence/
│  ├─ node_modules/  dist/  releases/  src-tauri/target/
│  └─ 设计基线.md  开发说明.txt  世界创建界面约定.txt  开始开发.ps1
├─ docs/WorldForge-Design/       新版设计、任务、决策和审计
├─ 参考/                       星球推演、civ-atlas 等原始参考资料
└─ _local-backups/              本阶段本机备份
```

## 目标目录树

仓库仍在 `D:/AI-GAME/game`。父目录继续容纳已有参考资料、旧文件与本地快照。目录名与对外产品名独立。

```text
game/
├─ AGENTS.md  README.md
├─ index.html  package*.json  tsconfig.json  vite.config.ts
├─ src/
│  ├─ app/                     React 入口、桌面/浏览器文件适配
│  ├─ map/workspace/           当前地图目录、iframe 适配与注入 UI
│  ├─ ui/                      React 工作区与通用组件
│  └─ legacy/
│     ├─ world/                旧 JSON schema 与配色包
│     └─ map/                  旧渲染、投影、自然生成及专属 Worker
├─ src-tauri/                  Rust 宿主与原生图标
├─ scripts/
│  ├─ build/                   地图输入校验、暂存补丁与 Windows 打包
│  └─ dev/                     已有本机启动脚本
├─ tests/
│  ├─ unit/  integration/
│  ├─ e2e/  support/
│  └─ fixtures/
├─ docs/                       设计包、任务、决策、审计与历史交接
├─ vendor/                     仅纳入通过许可评审的依赖或清单
└─ [忽略] .local-deps/  node_modules/  dist/  releases/  test-results/
```

现有 Worker 随其唯一使用方放置。等 WF-010 有真实模拟代码时再建立 `src/core/`，由该层拥有时钟与状态。未来地理查询走 `src/map/` 的只读边界，复用主地图点位查询、经纬坐标和邻接。图层渲染读取未来模拟的投影数据。地图像素坐标、旧球面网格索引与长期实体 ID 各自保留语义。领域模块、Mod、共享工具和统一资源目录随实际使用建立。

## 文件迁移对应与引用

| 当前文件或目录 | 目标 | 同步核对 |
|---|---|---|
| `src/main.tsx`、`src/platform.ts`、`src/style.css` | `src/app/` | 修改 `index.html` 入口和相对 import。先保留 `App` 行为及 React 启动点，拆分仅限已有地图适配职责。 |
| `src/planetCatalog.ts`、`planet-ui/*` | `src/map/workspace/`、`src/map/workspace/ui/` | 核对目录动态 import、iframe ref、同源和来源验证、就绪时序、导航消息、注入文件。产出继续提供 `planet/engine/index.html` 与 `planet/engine/app/world-store.js`。 |
| `src/world.ts` | `src/legacy/world/` | 更新 UI、Worker、文件适配及测试 import。保留 Zod schema、大小上限、生成器值和内容包 ID。 |
| `src/atlas.ts`、`atlas.worker.ts`、`legacyWorld.ts`、`natural/*`、`planetSource.ts`、`surface.ts`、`mapTypes.ts`、`MapPreview.tsx`、`Globe.tsx`、`AtlasMapPanel.tsx`、`PlanetSettings.tsx` | `src/legacy/map/`，测试移入 `tests/` | 保留 Worker 到 `new URL(..., import.meta.url)` 的模块关系、位图传输、vendor import、投影和材质资源。核对类型或组件的所有现存引用。 |
| `src/ui/*`、`src/vite-env.d.ts`、`src-tauri/*` | 保留所在层 | 更新 UI 到目录类型的引用，确保 Vite ambient 声明仍纳入 TS，原生配置、capabilities、图标、CSP、`frontendDist` 与 `devUrl` 随批验证。 |
| `planet-workspace.mjs`、`.d.mts`、`scripts/build-portable.mjs`、`开始开发.ps1` | `scripts/build/`、`scripts/dev/` | 改 Vite 插件引用、URL 基准、脚本工作目录、npm scripts 和 Windows 路径；核对临时目录、打包输入与输出。 |
| `src/**/*.test.ts`、`scripts/check-*.mjs`、`scripts/fill-dialog.ps1`、`examples/*` | `tests/unit/`、`integration/`、`e2e/`、`support/`、`fixtures/`，用户示例按用途保留 | 更新 Vitest 发现与 TS 检查、Playwright 默认 URL、原生辅助脚本路径、旧 JSON 样例、截图输出。将旧 UI 脚本的失效入口迁到当前入口，原有有效断言应保留。 |
| `../docs/WorldForge-Design/`、`设计基线.md`、`开发说明.txt`、`世界创建界面约定.txt` | `docs/`，根入口指向现行文档 | 经批准从父目录迁入或复制受控副本；保留旧目录时将其标为历史快照并用指向正式位置的说明，维护单一现行设计。修复相对链接，保留 WF 编号。 |
| `vendor-atlas/`、`vendor-planet/`、父目录参照包 | 见依赖方案 | WF-001A 的原件继续在原位置。归档经许可核对的 import 闭包后再做路径切换。 |
| `evidence/`、缓存、构建与发布目录 | 既有证据和产物保留，未来生成物写入忽略目录 | 私人存档、截图及机器本地环境配置留在本机。筛选可共享的自造夹具和文本验收记录。 |

## 地图依赖与可复现构建

- **星球推演 1.5.1。** 现有包含字体、图像及库的单项声明，示例为 fast-png、iobuffer、fflate 的 MIT 文本、Caveat 的 OFL 和云纹理署名。项目内四个复制的核心 JS 文件无覆盖其源码的许可证声明。需要权利人确认覆盖范围、修改和再分发条件，以及完整运行资产清单、署名和适用条款。便携参考包的 runtime/browser 本体不进入游戏仓库。 [复制来源说明](../../../references/worldweave-compat/vendor-planet/README.md)
- **civ-atlas。** 仓库本地副本带 AGPL-3.0 正文。追溯现有副本的具体来源和修订，按旧 Worker 的传递 import 核对自然生成匹配项并逐项核对资产许可。发布方式、保留声明及源代码提供义务由权利人或发布负责人确认。完整参考项目、没有被游戏调用的 UI／账户／历史模块和示例插件留在原处。 [许可证正文](../../../references/worldweave-compat/vendor-atlas/LICENSE)
- **建议接入方式。** 对无明确再分发授权的实现，版本管理只保存依赖清单、可审计补丁、获得依赖的说明与校验器。开发者从获授权渠道取得固定版本包，配置 `WORLDWEAVE_PLANET_SOURCE` 或放入项目内忽略的 `.local-deps/`。为主工作区 `site/engine` 与 `site/app` 锁定内容清单和 SHA-256，旧地图所用四个 JS 文件及需外部交付的 civ-atlas 模块也锁定版本、哈希和预期目录。对缺失、未知哈希或补丁锚点改变的输入立即报出具体问题。验证后仅从暂存目录构建，保持当前浏览器路径，使用全新暂存或按输入和补丁哈希隔离缓存。现有父目录来源只作为有说明的过渡输入。独立目录复验时显式输入已获授权的同版本依赖，验证通过后移除父目录硬编码。明确获准纳入 Git 的依赖才复制至 `vendor/`，并随包保留原声明。
- **发布检查。** 核对暂存白名单与运行期资源请求，确认 Worker、地球仪、字体、图像和 ZIP 库使用的资源及随包声明。发布前确认输入来源与产物再分发条件。当前本地可打包是工程复现证据。
- **命令接线。** 为 Vite 使用的工作区资源和 TypeScript 静态引用的旧地图模块明确准备顺序。旧模块需在 `tsc`、Vitest 与 Worker 打包前准备就绪。纯单测沿用关闭 Vite `publicDir` 的模式。将机器本地 MSVC/Rust 路径配置改为文档化的构建输入，不复制当前缓存中的机器配置。

## 更名与数据兼容

| 对象 | 执行选择 |
|---|---|
| 正式品牌 | HTML 标题、React 页眉、Tauri 窗口标题与 `productName`、`package.json` 和 lockfile 根包名更新为 Worldweave 对应值。npm 内部名用 `worldweave`。中文暂定“世衍”。同步 README 与发布说明。 |
| 原生构建和文件 | `desktop:portable` 输出 `Worldweave.exe`。当前 Cargo crate/bin 为 `app`、lib 为 `app_lib`，可保持内部名称并由脚本准确复制；若单独批准改 Cargo 名称，需同批更新锁文件、`main.rs`、原生测试与定位脚本。核对 EXE 元数据和新包文件名。旧产物保留原位置。 |
| Tauri/WebView2 持久化身份 | 保留 `dev.worldatelier.game`、生产来源 `tauri.localhost`、窗口 label、现有 WebView2 profile 选择及浏览器默认开发 origin。改 `productName` 后以基线 EXE 创建的隔离 profile 验证仍读取同一目录和数据。若运行观察表明产品名影响 profile 定位，停止发布并提交显式迁移方案。 |
| 兼容字符串 | 保留 `atelierNatural`、`atelier:*`、`world-atelier-natural-1`、其他生成器 ID、`naturalAdapterVersion`、`.planet.zip` 的 schema `planet-forge-world` / format 5 及引擎和规则版本检查。第三方项目名、署名和许可保留。 |
| 本地数据 | IndexedDB `planet-worlds-1.4.3`、`planet-world-assets-1.4.3`、`planet-creation-1`、`planet-forge-files`，以及现有 localStorage 键、草稿关联与文件句柄沿用。先以旧/新 EXE 顺序使用同一个隔离 profile，检查保存世界、草稿、素材、偏好及反向重开。旧 JSON 的 `format: 1` 与原有生成器路径单独对照。正式用户 profile 不参与测试。 |

## 执行顺序、风险与回退

1. **确认首提范围和第三方处置。** 复核工作树，批准后用显式文件清单暂存，审查 `git diff --cached` 并创建本地基线提交。将需外置的输入与验证过的本机备份建立可核对的映射。本地 Git 回退从该提交起，首提前按文件清单从快照恢复到新目录做比对。原工作树、原参考包和旧 EXE 保留。
2. **固定构建输入。** 先完成版本、校验、诊断和独立目录构建，保持原 Vite/Tauri 入口及运行期 URL。依赖版本或许可不符时停止该批，使用原输入和原构建入口恢复。将缺少素材引发的 404、Worker 异常、补丁锚点变更列为阻断。
3. **迁移源码和测试。** 先移动 app/UI 与主工作区适配，再集中移动整个旧地图链路和测试。每批单独审查 import、相对 URL、测试发现及构建结果。用局部提交回退失败批次。避免清理或重置未跟踪的用户文件。
4. **整理文档与产品名。** 保持正式入口唯一，然后做独立的品牌改动批次。重点检查用户数据是否与旧 EXE 一致可见。若出现读取丢失、旧基础图变化或兼容格式异常，保留测试副本与证据并回退该批。未评审的数据迁移及依赖替换保持待办。
5. **执行 WF-001C。** 在仓库外的独立 checkout 验证整套构建输入，在浏览器和隔离 Windows 生产宿主复验两个地图入口。记录命令、产物路径、退出码、比较指标及已知失败，保留旧可运行产物供互读和回退。

## WF-001C 回归验收

| 领域 | 通过门槛 |
|---|---|
| 构建、依赖、文档 | 从显式提供锁定依赖的独立目录运行 `npm run build` 与 `npm run desktop:portable`；缺配或哈希不符错误可定位。配置路径、使用方式和文档链接一致。 |
| 单元与旧兼容 | `npm test` 现有 10 项及纳入的有效回归全绿。在 UI 读取早期显示 JSON、旧自然生成器 JSON 和 `world-atelier-natural-1`，核对生成器版本、名称、内容包和旧地图交互，验证另存重开。 |
| 地图主工作区 | 程序生成固定种子 424242 后保存并重开，对照尺寸、河道数量与缓冲区指纹，保持国家数 0 和无历史；验证彩色轮廓图及灰度高度图、图片直接编辑、空白手绘及继续编辑。桌面和窄屏检查布局和焦点。 |
| 专题和地球仪 | 逐一切换自然专题，核对返回的渲染帧与画布显示；切换地球仪并回到平面地图。检查浏览器错误、资源 404 及镜头延续。 |
| 世界包和原生用户数据 | 从基线导出并在独立 profile 导入，核对种子、自然数据、地图名和导入图素材；新产物再导出供基线互读。采用旧/新 EXE 共用的隔离 WebView2 profile 验证目录、草稿、素材和偏好；原生文件对话框用独立测试文件。 |
| 生产宿主与正式品牌 | 用 `check-foundation` 验证独立 EXE 的内置资源、构建号、保存重开。文件名、可见标题和产品元数据为 Worldweave，兼容 token 按上表保持一致。报告所有既有缺陷和迁移后的行为差异。 |
