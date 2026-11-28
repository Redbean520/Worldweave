# ADR-001｜项目布局、地图依赖与品牌兼容

日期为 2026-11-28。WF-001B 已获用户授权。第三方再分发未获确认的范围继续待评审。

## 背景与方案

原 `game` 仓库依靠同级中文参考目录，由 Vite 直接复制原版资源并对副本打补丁。两套旧自然地图依赖混在正式目录，且品牌与存储身份使用相似字符串。可选做法包括将参考站整体入库、固定外部输入、替换地图引擎。

选用 **固定外部输入**。保留生成与编辑行为，提交接入补丁和 [地图输入锁](../../scripts/build/map-inputs.lock.json)，从权利人允许取得的确切本地输入准备。三组目录按路径和文件 SHA-256 验证。拿到授权副本的开发者可从任意路径准备依赖。许可明确后可单独审查适合入库的依赖闭包。

| 输入 | 现有来源与许可证据 |
|---|---|
| `planet-site` | 《星球推演》1.5.1 的 `site`。原包附库级 MIT、字体及云纹理条款等局部声明。未找到覆盖整个前端、Worker、全部图像及素材的一般再分发授权。 |
| `vendor-atlas` | Worldweave 旧地图使用的原项目兼容副本，附 GNU AGPL-3.0 文本。未独立确认准确上游修订号与所有资产来源。锁定的是已使用副本。 |
| `vendor-planet` | Worldweave 中原有的四个旧地图 JS 和来源说明，来自《星球推演》1.5.1。来源说明记载缺少覆盖这四个源码文件的一般许可证。 |

准备时把上面三个目录按顺序传给 `npm run maps:prepare -- <planet-site> <vendor-atlas> <vendor-planet>`。当前机器保留于父目录 `references/星球推演 · 1.5.1/site` 和 `references/worldweave-compat`。准备副本存放 `.local-deps/`。命令遇到未知哈希立即失败，版本升级须评审更新锁。游戏构建仍使用同源的 `planet/engine` URL 路径。仅本地打包。上传或共享地图引擎、产物及所含素材前，确认授权、署名和适用的公开源码义务。

## 品牌与回退

对外显示 Worldweave，英文项目标识符 `worldweave`，中文暂定“世衍”。Windows 打包使用 `Worldweave.exe`，Cargo 的 `app/app_lib` 仍是内部编译名称。

保留桌面应用标识 `dev.worldatelier.game`、窗口标签、`tauri.localhost`、现有 IndexedDB 名和 localStorage 键、`atelierNatural` 与既有通信协议。历史 JSON generator 与 `.planet.zip` schema、版本仍按原规则检查。此次没有应用数据迁移；验证基线与新版在隔离 profile 上顺序互读。若发现原用户环境读取差异，使用旧版 EXE 和原 profile 复核，另立迁移评审。父目录及代码的恢复步骤见 [迁移归档](../logs/WF-001B-001C.md)。
