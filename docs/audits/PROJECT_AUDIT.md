# Worldweave｜WF-000 审计与 WF-001A 基线

更新于 2026-11-28。WF-000 已由用户接受。项目名称、定位和流程见 [设计入口](../design/README.md)。具体目录迁移、品牌切换与回归标准见 [WF-001](../tasks/WF-001-baseline.md)。

## WF-000 已接受的结论

| 状态 | 源码证据与结论 |
|---|---|
| 已实现 | 当前新建世界进入星球推演 1.5.1 同源 iframe。Worker 生成自然地理，已有程序生成、两类图片导入、手绘、专题、地球仪和保存重开。主路径使用带经度环绕的经纬栅格。 [React 入口](../../src/app/main.tsx) · [主工作区补丁](../../scripts/build/planet-workspace.mjs) |
| 已实现 | JSON 读取使用 Zod schema 并按历史生成器分派。旧自然地图兼容层使用独立的 Worker、球面几何和投影，前端通过位图接口呈现。 [JSON schema](../../src/legacy/world/world.ts) · [兼容 Worker](../../src/legacy/map/atlas.worker.ts) · [自然引擎](../../src/legacy/map/natural/worldEngine.ts) |
| 部分实现 | 地图引擎内部已有点位查询、地理字段与邻接，宿主消息集中于打开、创建、返回和目录更新。跨编辑修订的稳定地块身份、对模拟公开的查询与叠加接口尚待设计。 [接入协议](../../scripts/build/planet-workspace.mjs) · [目录类型](../../src/map/workspace/planetCatalog.ts) |
| 占位 | 显示探针、组件样例与空白人文图层用于展示或为原渲染器提供兼容数据。保留 `atelierNatural` 和 `geographyOnly` 路径。 [探针](../../src/legacy/world/world.ts) · [组件样例](../../src/ui/FoundationDemo.tsx) · [自然分支](../../scripts/build/planet-workspace.mjs) |
| 尚未实现 | 当前 Worldweave 入口没有新版持续模拟、统一时钟、角色权限与直系继承、人口粮食、经济、政治军事、科技或自主 AI 的闭环。相关参考代码的存在不能作为当前玩法已接通的证据。现有地图存取没有模拟随机状态、待执行命令和历史分支。 [自然地图断言](../../tests/e2e/check-planet-workspace.mjs) · [应用状态与存档](../../src/legacy/world/world.ts) |
| 未知 | 大地图性能上限、稳定 ID 的长期规则、参考源版权覆盖范围及正式发行条件需各自验证。 |

## WF-001A 基线与保护

- Git 根为 `D:/AI-GAME/game`，父目录没有 Git。核对时 `main` 无提交、索引为空、无远程。Git 常规忽略后识别出 1,210 个未跟踪文件，其中 `vendor-atlas` 有 1,098 个。根忽略覆盖依赖、构建、发布、Rust target、测试输出及原生测试导出的 JSON，同级 Tauri 忽略覆盖生成 schema。以 SHA-256 对比本轮前的工程快照，游戏树内的版本候选及第三方源码只有项目交接文档发生预期变化。 [根忽略文件](../../.gitignore) · [Tauri 忽略文件](../../src-tauri/.gitignore)
- 进行了候选文件名和常见密钥特征扫描，包括环境文件、密钥容器、私钥头和常见服务令牌，未命中拟提交范围。扫描输出只保留文件名。这是一次静态筛查。证据路径含忽略的原生 PID 与测试保存，桌面本机构建环境配置在 `node_modules/.cache/atelier-native/build-env.json`，截图、用户数据和 WebView2 profile 不进入首提。现有普通候选文件中较大的 PNG 位于历史证据目录，最大的约 1.93 MB。桌面 EXE、`dist` 与 Rust 产物按生成物排除。
- 备份位于 [WF-001A 本机快照](../../../backups/WF-001A-20261128/manifest.csv)，共 1,729 文件、75,769,428 字节。逐文件将副本与源文件的 SHA-256 对比通过。范围包括本轮修改前的游戏源码、配置、`.git`、工程证据及历史文档、父目录设计文档和当前构建使用的星球推演 `site`。依赖缓存、可再生构建物及已有发布目录不重复复制。实际用户 WebView2 数据未纳入源码备份及验收。备份是同盘恢复点。回退时先恢复到独立目录并按清单校验。
- **首次提交拟纳入 86 个文件。** 允许清单为根配置与 lockfile、`AGENTS.md`、入口 HTML、接入脚本及声明、启动脚本、既有交接文档、`src/`、`planet-ui/`、`scripts/`、`examples/` 和非生成 `src-tauri/`。仓库外的新设计文档待 WF-001B 经评审整理。保留在本地快照且待许可核对的内容包括 `vendor-atlas/`、`vendor-planet/`、参考包及未经核查的资产，另排除 `evidence/` 与全部忽略目录。首提候选与当前还需本地第三方文件才能运行的快照是两个范围。具体路径见 [首提候选清单](../../../backups/WF-001A-20261128/proposed-git-files.txt)。本阶段未暂存、未提交、未推送。

## 运行验证

本机为 Windows 10.0.26300，Node 26.13.1、npm 11.20.0。Rust/Cargo 1.100.0 由既有打包脚本的本机配置提供。沿用已有依赖，未安装软件或 npm 依赖。浏览器验收使用 Edge，桌面验收使用独立的 WebView2 profile。

| 命令或验证入口 | 结果 |
|---|---|
| `npm test` | 退出 0，3 个测试文件、10 项通过。 |
| `npm run build` | 退出 0，TypeScript 检查和 Vite 生产构建通过。前端入口 chunk 约 879 kB，Vite 报 500 kB 体积提示。 |
| `npm run dev`，随后 `node scripts/check-planet-workspace.mjs` | 退出 0。程序生成种子 424242，保存重开保持 1,872 条河道、0 个国家及无历史。彩色轮廓、灰度高度图保存重开，导入后直接编辑、空白手绘草稿续编和旧 JSON 样例通过。 |
| `node scripts/check-ui.mjs` | 退出 1。脚本在旧首页“随机生成”入口超时；当前首页入口已改为“创建世界”。现行主工作区通过上项验收，旧脚本完整断言留待迁移。 |
| `node <备份目录>/check-legacy-current-entry.mjs` | 退出 0。通过当前首页导入 `display-probe-1`、`civ-atlas-1.8.0`、`planet-atlas-1`、`world-atelier-natural-1`，各自显示应有的可见画布。导出 JSON 后核对名称、种子和生成器标识。一轮临时测试误选了默认隐藏的球面画布，修正定位后四个场景均通过。 |
| `node <备份目录>/check-map-package.mjs` | 退出 0。八个自然专题可切换，地球仪画布可见并可返回地图。强制走浏览器下载分支后，`.planet.zip` 在全新浏览器上下文导入成功，尺寸 2176 × 1088、种子 424242、1,872 条河道与河道类型化缓冲区 SHA-256 均一致。第一次尝试等待下载超时。该验收覆盖当前程序地图世界包，未覆盖旧版本世界包、编辑素材互读和原生保存选择器。保留 [基线世界包](../../../backups/WF-001A-20261128/wf001a-generated.planet.zip) 供 WF-001C 使用。 |
| `npm run desktop:portable` | 退出 0。MSVC 链接警告 LNK4099 指向缺失 PDB。生成 [基线免安装版](../../../releases/windows/20261128T143400477Z/WorldAtelier.exe)。此阶段仍按历史品牌出包。 |
| `node scripts/check-foundation.mjs --exe <基线 EXE> --world` | 原脚本首次退出 1，CDP 接通时首页仍为启动空白页，URL 主机名断言收到空值。在本机快照旁使用临时脚本，等待 URL 进入 `tauri.localhost` 后运行同一组断言，退出 0。通过独立 EXE 启动、构建号、组件、创建分支、程序生成、目录返回、刷新重开与内置资源检查。应用源码及仓库中的测试脚本没有改动。 |

运行地图验收期间并行打包时，开发服务的文件观察器记录了 Rust target 和 EXE 的 EBUSY 警告。已启动的浏览器与桌面用例仍按表中结果结束。本轮核对了现行设计和工程交接共 27 份 Markdown 文档的相对文件链接。

完成本轮审查后，先确认首提范围和第三方处置，再进入 WF-001B。原地图源、引用路径、内部标识、用户数据和既有产物保持当前状态。
