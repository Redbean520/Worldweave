# 当前交接

**2026-11-29 · WF-002 已通过工程验收。**

- 正式仓库 `D:/AI-GAME/Worldweave`，GitHub 私有仓库 [Redbean520/Worldweave](https://github.com/Redbean520/Worldweave)，本地 `main` 跟踪 `origin/main`。起始提交 `ae1bb68`。
- 当前地图接口、身份规则、通信与所属数据见 [MapAccess](docs/architecture/map-access.md) 和 [地图身份决策](docs/decisions/002-map-identity.md)。保留原地图、旧 JSON 和世界包兼容入口。
- [验收与性能记录](docs/logs/WF-002.md) 包含生产构建、地图回归、Edge 和 WebView2 的实际结果。 [当前便携产物](../releases/windows/20261129T070601271Z/Worldweave.exe)
- 接手时按 [协作规范](AGENTS.md) 的首发前验收规则执行。下一次便携构建使用固定输出路径。
- [构建与验收卫生](docs/logs/build-hygiene.md) 记录固定产物路径、原生测试 EXE 清理和设置页空入口移除。父目录存量 EXE 未删除，清理范围仍需单独确认。
- WF-010 需单独授权。时钟接入可依赖 `MapAccess` 并固定所接受的地图修订。第三方地图引擎再分发许可、独立世界分叉和更早世界包兼容样本待后续处理。
