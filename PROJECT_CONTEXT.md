# Worldweave 项目上下文

**Worldweave** 是正式英文名称，标识符 `worldweave`，中文为“世衍”。WorldForge 是原开发代号，World Atelier / 世界工作台 是早期桌面品牌。历史任务继续使用 WF 编号。

## 愿景与边界

用一套自主推进的世界模拟支持角色、国家、观察者和创造者模式。正常角色死亡后只允许合格直系后代继承。战争在战略主地图抽象结算。核心模拟采用本地规则，LLM 为可选能力。完整目标和范围见 [GDD](docs/design/GDD.md) 与 [设计决策](docs/decisions/000-design-baseline.md)。

## 工程入口

- [src/app/main.tsx](src/app/main.tsx) 连接标题页、主菜单、世界目录、主地图 iframe 和旧 JSON。React 界面在 [src/ui](src/ui)，设计令牌在 [tokens.css](src/ui/tokens.css)。导航和有效设置见 [主界面设计](docs/design/MAIN_MENU.md)。
- [src/map/workspace](src/map/workspace) 保存主地图目录适配及工作区资源。[构建接入](scripts/build/planet-workspace.mjs) 将锁定地图库暂存到 `planet/engine`，保留 `atelierNatural`、`geographyOnly` 与原地理生成。[只读地图接口](docs/architecture/map-access.md) 通过同源 iframe 和现有 Worker 提供带修订的地块引用、自然属性与空间查询。
- [src/legacy/world/world.ts](src/legacy/world/world.ts) 定义旧 JSON 校验。[旧 Atlas Worker](src/legacy/map/atlas.worker.ts) 根据生成器分派自然地图兼容链路。旧自然引擎的球面网格、投影和空间索引独立于主工作区栅格。
- [src-tauri](src-tauri) 提供桌面宿主和文件接口。正式 Windows 产物为 `Worldweave.exe`。`dev.worldatelier.game`、`tauri.localhost`、IndexedDB 和历史消息、schema、生成器标识作为兼容契约保留。
- 地图来源及许可认定见 [决策 001](docs/decisions/001-workspace-and-map-inputs.md)。锁定输入与第三方原文件在仓库外，测试与许可评审只使用受控素材。

## 持久化与已知工程差距

主地图使用 IndexedDB 目录、图片素材、手绘草稿、localStorage 索引及 `.planet.zip`。旧 JSON 使用 `format: 1` 的既有生成器标识。菜单设置和世界简介使用独立的本机元数据键。保持历史名称和存储键的兼容含义。数据迁移须独立评审并用隔离 profile 验证往返。 [主界面接口](docs/architecture/launcher.md)

当前可运行能力集中于地图工作台。模拟将通过 [MapAccess](src/map/workspace/mapAccess.ts) 读取自然地理，并拥有时间、人口、人物、家族、聚落、政区、领土、经济、军事和事件状态。[地图身份决策](docs/decisions/002-map-identity.md) 定义地块和存档兼容。第三方再分发授权、模拟规模和后续玩法仍待对应任务。实时结论见 [STATUS](STATUS.md)。
