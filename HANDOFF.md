# 当前交接

**2026-11-29 · WF-001B / C 已交付。** [开发日志](docs/logs/WF-001B-001C.md) 记录实际改动、命令结果、测试问题及迁移清单。

- 正式仓库为 `D:/AI-GAME/Worldweave`。本地回退基线 `36a1be0`，重构提交 `e358365`，验收和最终交接见当前 `main` 最近提交。交付时正式工作树干净，无远程及推送。
- 本轮改动覆盖 `src/app`、`src/map/workspace`、`src/legacy`、`scripts/build`、`tests`、根记忆文档及 `docs`。主地图、旧 JSON 和存储身份沿用。依赖以哈希锁定的外置输入准备。 [ADR-001](docs/decisions/001-workspace-and-map-inputs.md)
- 真实结果包括前端和桌面构建、10 项单测、完整地图链路、重构前后世界包、原生 JSON 对话框、旧版和新版共用隔离 profile 的互读。Windows 文件对话框按原生 Edit 类定位，CDP 等待真实应用页。网络 npm Registry 安装本轮未通过，独立构建复用已核对版本的本机依赖。
- 下次先读 [AGENTS](AGENTS.md)、[PROJECT_CONTEXT](PROJECT_CONTEXT.md) 和 [STATUS](STATUS.md)，查看 Git。若用户批准 [WF-002](docs/tasks/WF-002-map-interface.md)，优先阅读 [主地图接入脚本](scripts/build/planet-workspace.mjs) 和 [目录适配](src/map/workspace/planetCatalog.ts)。
- 当前无后续授权。WF-002、许可待定输入的分发、存储迁移、重写地图和新增玩法都不自动开始。
