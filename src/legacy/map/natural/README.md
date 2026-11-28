# 自然引擎来源

- 旧版地质、噪声、图像高程与输入处理来自星球推演 1.5.1，构建前准备到 `.local-deps/vendor-planet`。自然生成按真实半径驱动地质阶段并保留连续高程、原始板块与湖盆。
- 球面剖分、排水、气候、洋流和生态原语来自项目既有 civ-atlas 副本，构建前准备到 `.local-deps/vendor-atlas`。输入和许可范围记录在 [ADR-001](../../../../docs/decisions/001-workspace-and-map-inputs.md)。
- 世界参数、生成调度、地质到球面地块的直接采样、季节日照、底图与视口绘制、投影和测距由本目录维护。旧版重建适配在 ../legacyWorld.ts，地球仪由 ../Globe.tsx 维护。
