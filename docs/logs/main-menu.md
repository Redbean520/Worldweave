# Worldweave 主界面与长期质量治理

2026-11-29。交付启动页、主菜单、世界列表及管理、真实设置与制作信息。地图工作区通过原引擎接入，保留旧 JSON 和自然地图用途。

- 界面、数据及限制见 [设计](../design/MAIN_MENU.md) 和 [架构](../architecture/launcher.md)。
- 根目录 [AGENTS.md](../../AGENTS.md) 新增长期质量治理及逐任务工程检查。
- 删除无调用方的旧 PlanetSettings 组件和旧地图图片文件转换入口。保留旧 JSON 导入、调色包、旧地图解码与渲染。主机旧世界卡片布局由真实列表详情组件接管。
- 发现传统首页的测试入口已变更，旧断言改走新菜单继续验证实际地图功能。当前会话工具未提供 DSH 桥，由 Codex 执行并复核。

## 实际文件范围

| 范围 | 修改 |
|---|---|
| 项目规范与状态 | `AGENTS.md`、`README.md`、`PROJECT_CONTEXT.md`、`STATUS.md`、`HANDOFF.md` |
| 主机入口、配置和权限 | `src/app/main.tsx`、`platform.ts`、`preferences.ts`、`product.ts`、`src/vite-env.d.ts`、`package.json`、`tsconfig.json`、`vite.config.ts`、`src-tauri/capabilities/default.json` |
| 共用界面与正式页面 | `src/ui/Launcher.tsx`、`MenuSettings.tsx`、`WorldHome.tsx`、`WorldSources.tsx`、`controls.tsx`、`tokens.css`、`launcher.css`、`foundation.css`、`world-home.css`、`world-sources.css`、`assets/title-relief.png` |
| 地图接入与旧版清理 | `scripts/build/planet-workspace.mjs`、`src/map/workspace/planetCatalog.ts`、`ui/workspace-command.js`、`ui/workspace.js`、`ui/workspace-wizard.css`、`ui/workspace-wizard.html`、`src/legacy/map/surface.ts`。移除 `src/legacy/map/PlanetSettings.tsx`。 |
| 自动化 | `tests/e2e/check-launcher.mjs`、`check-foundation.mjs`、`check-map-package.mjs`、`check-native.mjs`、`check-planet-workspace.mjs`、`check-profile-compat.mjs`、`check-ui.mjs`、`tests/support/desktop.mjs`、`launcher.mjs` |
| 设计和架构文档 | `docs/design/MAIN_MENU.md`、`docs/design/README.md`、`docs/architecture/launcher.md`、`docs/architecture/overview.md`、本日志 |

## 工程质量检查

| 项目 | 核对结果 |
|---|---|
| 重复实现 | 目录、改名、删除、地图创建和世界包编码复用现有引擎。主机与工作区沿同一删除入口。 |
| 硬编码 | 游戏版本来自 npm 项目元数据，构建号来自正式打包。可生效设置集中于本机配置。地图种子、半径和网格使用引擎参数。 |
| 组件与令牌 | 扩展既有按钮、Field、Panel、Tabs、Notice 和 Dialog。统一令牌集中在 `tokens.css`。地图工具保持兼容主题。 |
| 废弃代码 | 移除引用已断开的旧表单与文件转换入口，重写旧 React 卡片视图。继续保留可读旧 JSON 的栅格、色包、解码和渲染路径。 |
| 文档 | 根目录长期记忆已同步。设计记录交互与设置生效范围，架构记录数据和边界。 |
| 技术债务 | 同一世界的目录独立副本仍受引擎键约束。简介仅保存在本机，历史世界缺失创建元数据时按已有证据显示。 |
| 测试覆盖 | 主界面新增浏览器和桌面验收。旧脚本更新导航、焦点和状态选择器，保留地图与存档断言。 |
| 功能与兼容 | 素材和世界包由原引擎处理，生成算法和持久化身份未迁移。覆盖范围及未验证项见下节。 |

## 验收记录

- `npm run desktop:portable` 通过 TypeScript、生产前端和 Rust 原生构建，构建号 `20261129T031739811Z`。Vite 的前端 chunk 体积提示和 MSVC LNK4099 警告仍存在。 [免安装版](../../../releases/windows/20261129T031739811Z/Worldweave.exe)
- `npm run test:launcher -- --exe <验收产物>` 退出 0。使用隔离 WebView2，原生选择和导出 WF-001A `.planet.zip`，校验实际 ZIP 字节与桌面设置持久化。确认退出后观察到应用进程结束。首次退出版走关闭事件回调，Tauri 需要窗口销毁权限。改为先保存草稿、再经授权的最终关闭操作。
- `npm run test:desktop -- --exe <验收产物> --world` 退出 0。实际 Tauri 页面、构建号、组件样例、来源选择、固定种子生成、目录入库和重开通过。
- `npm run test:launcher` 在生产预览退出 0。标题、六个菜单、空目录提示、390 px 宽度、键盘移动、设置持久化、真实缩略图、名称与简介、重命名、导出副本、删除确认后重导、继续与浏览器退出均通过。浏览器检查了旧 JSON 配色包未保存提醒。首轮重开时要求正确等待地图完成，其后关闭或返回会先等待已有保存事务。
- `npm run test:native-files -- <验收产物>` 退出 0。原生 JSON 打开与另存、三种旧图片解释、历史生成器兼容通过。
- `npm run test:profile -- <此前 EXE> <验收产物>` 退出 0。旧版、新版、旧版共用隔离 WebView2 配置，可重开同一世界与两代草稿，旧 EXE 可导入对照世界包。
- 使用 Playwright 在隔离的 WF-001C EXE 里读取新「世界管理」刚导出的包，退出 0。核对世界名、种子 424242、2176 × 1088 和 1,872 条河道。
- `npm test` 退出 0。3 个文件共 10 项兼容与地图测试通过。
- `npm run test:maps` 在生产预览退出 0。通过固定种子地图保存重开、彩色轮廓图、灰度高度图、图片直接编辑、空白手绘续编、地球仪与八个自然专题、两代 `.planet.zip`、旧 JSON、投影、跨经线缩放和三种旧版图片解释。
- 已在开发服务关闭后启动正式 EXE，并核对实际原生窗口标题。演示窗口使用独立 WebView2 配置。

## 剩余事项

独立本机世界副本需评审世界身份方案。部分设置的作用范围限于菜单。未接通的功能不显示空入口，当前范围见设计状态表。旧记录的缩略图沿用原引擎低分辨率预览，更早引擎版本的世界包样本仍未取得。第三方地图引擎的完整再分发许可继续待确认。后续候选为 [WF-002](../tasks/WF-002-map-interface.md)，等待授权。
