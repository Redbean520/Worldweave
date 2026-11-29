# 主地图只读接口

[身份决策](../decisions/002-map-identity.md) · [实现与验收](../tasks/WF-002-map-interface.md)

## 入口与所有权

[mapAccess.ts](../../src/map/workspace/mapAccess.ts) 定义类型和 `MapAccess`。现有 [workspace hook](../../src/map/workspace/planetCatalog.ts) 以 `workspace.map` 提供实例。React 或 Tauri WebView 中的模拟接入层可使用该实例，测试或独立模拟可传入同契约实现。自然地理的权威数据位于现有地图 Worker。[map-query.js](../../src/map/workspace/map-query.js) 实施只读查询，[构建接入](../../scripts/build/planet-workspace.mjs) 在暂存时连接现有 Worker、引擎和存档。旧 JSON 继续经原有独立兼容链路。

地图提供自然地理和空间关系。模拟负责人口、人物、家族、聚落、国家、行政区、领土、生产和库存、经济资源、军事单位、历史与事件。农业潜力进入经济规则，河流位置进入聚落与运输规则，地形进入军事移动规则。数据所有权留在各自领域。

## 接口

| 方法 | 返回 |
|---|---|
| `getMetadata()` | 世界、地图、修订、栅格规格和种子 |
| `locate({longitude, latitude})` | 对应的 `CellRef` |
| `getPosition(cell)` | 地块格心经纬度 |
| `getCell(cell)`、`getCells(cells)` | 自然属性，批量保留顺序和重复引用，任一输入无效时整批拒绝 |
| `getNeighbors(cell)` | 引擎 `NB` 的实际邻居，含对角、经度环绕，极区排除越界格 |
| `getDistanceKm(from, to)` | 引擎 `gcKm` 的格心球面大圆距离，单位 km，范围 0 至 π × 半径 |
| `getSpatialInfo(cell)` | 格心、经纬边界和引擎纬圈格面积，单位 km²，正数 |
| `validateCell(cell)` | `valid`、`invalid-cell`、`wrong-world`、`wrong-map`、`stale-revision` |
| `getRevisionStatus(snapshot)` | `valid`、`wrong-world`、`wrong-map`、`stale-revision` |
| `getCapabilities()` | 当前支持的自然字段名与最大批量尺寸 1024 |

`CellRef = {worldId, mapId, revision, cellId}`。地块 ID 是规范 `列:行` 字符串，作用域为地图。拒绝非规范、负数、缺失或超过范围的格引用。当前栅格为 `equirectangular-half-v1`，分辨率取创作与引擎邻接格，规格含实际宽、高和球体半径。世界种子 424242 的默认样例为 1088 × 544 地块，全分辨率图为 2176 × 1088。 `probe` 按全图格心对应坐标 `[2×列+1, 2×行+1]` 取样。位置原点在西北，列向东、行向南。经度单位为度，有限输入环绕至 [-180,180)，纬度有限且位于 [-90,90]。+90/-90 分入首/末行，极点经度仍按输入分列。东侧边界可返回 +180；其余位置输出为格心。屏幕定位继续用原 `MapView.toGrid/toScreen`，需要时由界面转换渲染坐标。

## 地理数据契约

每个结果通过 `cell.revision` 声明数据所属修订。缺失、越界值和字段不适用用 `null` 表达。未列出的属性可由 capabilities 判定为不支持。

| 字段 | 类型、单位与有效范围 | 数据来源与缺失 |
|---|---|---|
| `elevationM` | 有限整数，米，含正值、零和负值 | `probe.elev`，以海平面为零，海洋取海底，湖泊取湖面。非有限值为 null |
| `surface` | `land\|lake\|ocean` | `probe.land/lake`，按格心分类 |
| `lakeDepthM` | 非负整数，米 | `probe.lakeDepth`，仅湖泊，缺失为 null |
| `temperatureC` | 有限数，°C | `Cl.Tann` 年均温，格心采样 |
| `precipitationMmPerYear` | 非负数，mm/年 | `Cl.Pann` 年降水，格心采样 |
| `koppen` | 引擎柯本代码字符串 | `Cl.koppen` 对应 `Climate.KOPPEN`，无有效分类为 null |
| `biome` | 引擎群系标签字符串 | `Cl.biome` 对应 `Climate.BIOMES`，无有效分类为 null |
| `vegetationCover` | [0,1] 比例 | `Cl.veg` 经 probe 归一，水体或缺失为 null |
| `flowM3s` | 非负数，m³/s | `Hy.q` 格心年平均径流累积值，水体为 null |
| `basin` | 整数 1–90 | `Hy.basinId`，本修订内主要流域编号，未分配和较小流域为 null |
| `river` | 布尔 | 引擎半分辨率 `geography.order > 0`。判定使用格内径流阈值与陆地掩码，和格心流量的采样尺度有别 |
| `agriculturePotential`、`habitability` | 各为 [0,1] 指标 | `Society.run({geographyOnly:true})` 的自然潜力，按半分辨率地块。引擎定义的零值保留 |

地形分类为海陆湖。手绘专题的悬浮地貌依赖渲染专用起伏场，细分地貌当前未纳入模拟接口。稳定河段 ID、流域全覆盖、实际粮食产量、路径成本和通行性当前没有公开字段。

## 消息、超时与缓存

宿主向当前同源 iframe 发送 `{type:'atelier:map-query', id, query:{op,...}}`。回应为 `{type:'atelier:result', id, value}` 或含 `error, errorCode` 的失败包。iframe 只接受来自同源直接父窗口的消息。宿主只接受当前同源 iframe 的消息。现有 Worker 通道发送 `{type:'worldweave-map-query', id, session, identity, query}`，使用独立序列和 `{type,id,data}` 或错误载荷响应。两段 ID 各自在其通道内匹配，未登记或已超时的回应被丢弃。

开始加载、关闭或公布新地图时，iframe 提升会话代数并通知宿主 `atelier:map-changed`。宿主清理在途地图查询，iframe 在返回前再次检查代数，Worker 校验生成令牌和等待计算前后的世界对象。该代数只用于通信。加载中返回 `map-loading`，无可用地图返回 `no-map`，切换期间失效返回 `map-changed`。Worker 异常返回 `worker-error`，重新打开后恢复。Worker 与宿主超时分别为 10 秒和 15 秒。

自然修订为 SHA-256 内容指纹，输入包括协议版本、栅格规格、查询所用自然数组和湖底修正。首次查询时在 Worker 内计算。同一世界对象共享正在计算及已完成的指纹，失败后允许重算。世界对象切换后开始新指纹计算。同一修订内查询实时读取现有数组，避免跨修订结果缓存，也避免把全图数组复制过通信通道。调用方以地图 ID 和修订为缓存范围，跨修订重新验证和定位。面积、距离及分类算法升级涉及契约语义变化时应同步升级地理修订算法版本。
