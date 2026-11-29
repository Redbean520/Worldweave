# Worldweave｜设计与实施文档

**Worldweave** 是一款开放式世界战略与文明模拟游戏。项目标识符为 `worldweave`，中文为“世衍”，原开发代号为 WorldForge。WF 任务编号继续沿用。

本目录是现行设计基线。源码、运行与构建入口见 [Worldweave](../../README.md)。历史品牌、第三方引擎及存档标识的处置见 [WF-001](../tasks/WF-001-baseline.md)。

## 阅读顺序
1. [AGENTS](../../AGENTS.md) 说明会话如何接续。
2. [愿景](VISION.md) 与 [设计总纲](GDD.md) 记录长期设计。
3. [架构](../architecture/overview.md) 记录逻辑边界和待决接口。
4. [开发规则](../development/DEVELOPMENT_RULES.md) 与 [协作工作流](../development/CODEX_WORKFLOW.md) 记录实施和验收约束。
5. [开发路线](../development/ROADMAP.md) 与 [状态](../../STATUS.md) 分别记录计划与实际进度。
6. [系统规格](systems) 记录各领域的详细规则与最低验收。
7. [决策](../decisions) 记录已确认、冲突与未定事项。
8. [WF-001](../tasks/WF-001-baseline.md) 记录分阶段执行方案与验收门槛。
9. [工程审计](../audits/PROJECT_AUDIT.md) 记录已接受的 WF-000 结论及 WF-001A 实测。
10. [主界面设计](MAIN_MENU.md) 记录现行页面关系、令牌、组件和设置状态。

独立 RTS 战术场景已取消。保留现有自然地图和旧 JSON 兼容。后续玩法以各任务的实际授权为准。
