# Worldweave｜WF-001A 阶段状态存档

以下内容保留本地基线提交前的现场。当前状态由 [仓库 STATUS](../../STATUS.md) 维护。

更新于 2026-11-28。正式名称 Worldweave，项目标识符 `worldweave`，中文暂定“世衍”。产品界面和构建名称等待 WF-001B 批次更新。

| 事项 | 状态 | 证据 |
|---|---|---|
| WF-000 | 已完成，用户已接受 | [源码审计](../audits/PROJECT_AUDIT.md#wf-000-已接受的结论) |
| WF-001A | 源码备份与基线验证已完成，首次提交的 86 文件候选待确认 | [运行、限制及提交范围](../audits/PROJECT_AUDIT.md) |
| 技术栈 | TypeScript、React、Vite、Tauri 2。自然地图通过同源 iframe 和 Worker 接入。 | [实际依赖](../../package.json) · [接入脚本](../../scripts/build/planet-workspace.mjs) |
| 地图和持久化 | 已验证程序生成、两类图片导入、手绘重开、自然专题、地球仪、旧 JSON 样例及当前程序地图世界包往返。原有脚本问题与未覆盖的兼容场景见运行记录。 | [基线验收](../audits/PROJECT_AUDIT.md#运行验证) |
| 版本保护 | 本机校验快照已建立。Git `main` 当前无提交，索引未暂存，无远程。 | [备份与首提清单](../audits/PROJECT_AUDIT.md#wf-001a-基线与保护) |
| 统一世界模拟 | 尚未接通。当前地图保留自然生成分支。 | [生成接入](../../scripts/build/planet-workspace.mjs) |
| WF-001B、WF-001C | 方案待评审，未执行迁移及重构后验收。 | [实施方案与验收](../tasks/WF-001-baseline.md) |

后续变更按任务记录实际文件、实际命令、结果与阻塞。
