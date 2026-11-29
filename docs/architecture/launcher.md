# 主界面与地图目录接口

状态为现行实现。导航、主题、组件和设置见 [主界面设计](../design/MAIN_MENU.md)。

- [App](../../src/app/main.tsx) 持有菜单路由和平台反馈。[Launcher](../../src/ui/Launcher.tsx) 管理页面框架并恢复焦点。[preferences](../../src/app/preferences.ts) 读取及持久化已生效的菜单选项。启动标题可在地图 iframe 加载前显示。
- [planetCatalog.ts](../../src/map/workspace/planetCatalog.ts) 调用同源 iframe。消息带请求 ID，校验来源与 Window，回传结果或失败。目录在加载后通过地图世界存储的只读事务投影，实际打开、持久化和世界包编解码由现有地图引擎执行。
- 目录中的名称、时间、种子、缩略图和尺寸来自真实条目或地图摘要。兼容状态使用地图引擎当前规则及状态校验，具体素材损坏仍可能在打开时才发现。缺失时间或尺寸明确显示未记录。
- 本机 `worldweave:map-catalog:` 元数据补充最近打开时间、来源和简介，使用地图键或草稿 ID 做关联。不更改 IndexedDB 结构、世界身份、旧存档或世界包字段。简介为本机注释，不随世界包交换。已有世界未记录创建流程时，只显示配置能支持的来源推断。
- 世界 ID 由地图生成配置决定。复制操作写出真实独立世界包；同一包导回目录会按现有地图键归并。尚无同一目录下独立世界副本。删除须二次确认，保留已导出文件和独立绘图草稿。
- [platform.ts](../../src/app/platform.ts) 共享文件选择及下载逻辑。Windows 原生使用 Tauri 对话框和限定的文件权限，浏览器使用文件选择和下载。退出或返回地图前等待原编辑器安全保存。 `dev.worldatelier.game` 与现有数据库名称保持兼容。
- [旧 JSON 路径](../../src/legacy/world/world.ts) 保留 Zod 校验、原图与各历史生成器。当前没有正式模拟存档。地图接口标准化由独立的 [WF-002](../tasks/WF-002-map-interface.md) 承接。
