# Worldweave · 世衍

Worldweave 是一款开放式世界战略与文明模拟游戏。项目标识符为 `worldweave`，中文名为“世衍”。当前版本从正式标题页进入主菜单，提供世界管理、设置、制作信息及自然地图工作台。地图支持自然生成、图片导入、手绘、图层、地球仪、世界包及旧 JSON 读取。

工程采用 TypeScript、React、Vite 和 Tauri 2。主地图通过同源 iframe 和 JavaScript Worker 接入星球推演 1.5.1。旧地图用独立 Worker、Three.js 和兼容 JSON 格式。

| 目录 | 职责 |
|---|---|
| `src/app`、`src/ui` | 启动、当前世界工作台、平台文件入口及 React 组件 |
| `src/map/workspace` | 主地图目录、iframe 集成与 [只读地图接口](docs/architecture/map-access.md) |
| `src/legacy` | 历史 JSON、自然地图生成与渲染兼容 |
| `src-tauri`、`scripts` | 本地桌面宿主、依赖准备、构建与启动 |
| `tests`、`docs` | 验收、样例、设计、任务与历史记录 |

## 准备与运行

需要 Node/npm。Windows 桌面构建还需要 Rust MSVC、Windows SDK / MSVC 工具链和 WebView2。由有权提供者取得锁定版本的 `planet-site`、`vendor-atlas` 和 `vendor-planet`。依赖版本及准备方式见 [地图输入与权限决策](docs/decisions/001-workspace-and-map-inputs.md)。

```powershell
npm ci
npm run maps:prepare -- "<授权的 site 目录>" "<兼容 civ-atlas 目录>" "<兼容 planet JS 目录>"
npm run dev
```

开发服务在 `http://127.0.0.1:1420`。地图输入准备到忽略目录 `.local-deps` 并按文件内容校验。可移动仓库根目录，命令由项目相对路径解析。Vite 在构建中暂存源并注入工作区改动。

```powershell
npm test
npm run build
npm run test:launcher                     # 需先启动开发服务或生产预览
npm run test:maps                         # 需先启动开发服务或生产预览
npm run test:map-access                   # 同上。覆盖地图契约、修订、故障和性能
npm run desktop:portable
npm run test:launcher -- --exe "<Worldweave.exe>"
npm run test:desktop -- --exe "<Worldweave.exe>" --world
npm run test:native-files -- "<Worldweave.exe>"
npm run test:profile -- "<旧版 EXE>" "<Worldweave.exe>"
```

浏览器端到端使用 Edge，原生用例使用隔离 WebView2。可通过 `WORLDWEAVE_TEST_URL` 指向生产预览，通过 `WORLDWEAVE_BASELINE_PLANET_ZIP` 选择已知 WF-001A 世界包。用 `WORLDWEAVE_GENERATED_PLANET_ZIP` 可让旧 EXE 在 profile 回归中导入 `test-results/world-packages/worldweave-roundtrip.planet.zip`。免安装版默认输出到父目录 `releases/windows/<构建号>/Worldweave.exe`，可设置 `WORLDWEAVE_RELEASE_DIR`。开发桌面宿主可运行 `npm run tauri -- dev`。验收清单见 [WF-001](docs/tasks/WF-001-baseline.md)。

## 项目文档

[协作规范](AGENTS.md) · [项目上下文](PROJECT_CONTEXT.md) · [实时状态](STATUS.md) · [当前交接](HANDOFF.md) · [设计入口](docs/design/README.md) · [主界面](docs/design/MAIN_MENU.md) · [架构](docs/architecture/overview.md)
