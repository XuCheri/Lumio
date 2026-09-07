# 水印编辑器 P3：栅格绘画层落地方案（画师版）

> 文档角色（2026-09-07）：历史研究材料，仅保留设计背景；其中范围、进度、外部版本及商业判断未在本轮复核。当前需求见[一期基线](prd-v1.md)，实现见[开发现状](project-status.md)，实施以[路线图](roadmap.md)为准。

> 调研日期：2026-07-08 · 触发：画师客户内测反馈（对标 MediBang Paint），要绘画级能力。
> 方法：5 路并行调研（skia兼容/wasm · 绘画API · 选区 · 混合架构 · 画师交互）→ 架构综合 → 7 条论断对抗式核查。
> 前置：[watermark-flow-marketplace-plan.md](./watermark-flow-marketplace-plan.md)（矢量 A+B 档已落地）。

## 零、最重要的结论（改变了"引入 Skia"的前提）

**端分流：H5 用 canvas2d 承接绘画（零 WASM、零 Skia），Skia 只在原生端后期引入。**

这化解了当初排斥 Skia 的核心理由（3MB CanvasKit wasm + 大陆 CDN/合规）。画师要的绝大部分——画笔、橡皮、alpha lock、高斯模糊、调色、以及**所有选区功能**——canvas2d 都能做，**H5 现在就能上，不引任何重依赖**。Skia 推迟到原生阶段，只补 canvas2d 缺的两样：RuntimeShader 自定义滤镜、压感纹理笔刷。

核查佐证：`skia 2.6.9 × reanimated 4.3 × RN 0.85 × React 19` 可协作（verdict #4 confirmed）；但更关键的是——**根本不需要在 H5 上跑 Skia**（arch 报告裁决，verdict #1/#2/#7）。

## 一、架构裁决

- **栅格层 = doc.layers 里一张有序的 `raster` 层**（与 image 同构）。在现有 RN 预览栈就是一张 expo-image PNG，天然按数组序参与 z 序与混合模式，**没有跨渲染器叠加问题**（否决"Skia Canvas 插在 RN View 之间"的方案 A）。
- **绘制 = paint mode 覆盖层**：点"画笔"进入 paint mode，在当前激活的栅格层上盖一块全屏绘制表面（**H5 = canvas2d / 原生 = Skia 离屏**），退出时 `toDataURL/snapshot` 回写该层 PNG。
- **选区 = 纯 JS 跑在 RGBA `Uint8Array` 上**，与渲染引擎解耦：Web 喂 `getImageData()`，原生喂 Skia `readPixels()`，**同一套算法两端复用**。可用 `magic-wand-tool`（MIT：floodFill/traceContours/createBorderMask）+ 自写 alpha 阈值。**选区功能完全不依赖 Skia/WASM。**
- **终态（上原生后）**：写 `ResolvedDoc→Skia` 统一重放器，把预览+导出都收敛到 Skia，顺带补齐**原生高清导出**（现 Alert 占位）和**原生 mixBlendMode**（现 web-only 近似）。solveDoc 仍是唯一事实源。

## 二、canvas2d 能力映射（H5，零 wasm）

| 画师需求 | canvas2d 实现 |
|---|---|
| 画笔 | 手势采点 → `quadraticCurveTo` 中点平滑；`perfect-freehand` 做变宽笔锋 |
| 橡皮擦 / 擦脸 | `globalCompositeOperation = "destination-out"`（在**该层独立离屏 canvas** 上，否则打穿下层） |
| 保护透明度 alpha lock | `"source-atop"`（只落在已有 alpha 上） |
| 高斯模糊 / 调色滤镜 | `ctx.filter = "blur(px)" / "brightness()/contrast()/hue-rotate()..."` |
| 按不透明度选区 | 读该层 alpha 通道 → 阈值 → 选区 mask（客户："所有打法都需要"） |
| 选区内移动/删除 | `"destination-in/out"` + mask |
| 选区描边 | canvas2d 无形态学 → 8 方向平移近似 / 轮廓提取（Skia 端用 Morphology 更准） |
| 框选/魔棒/套索 | magic-wand-tool（floodFill）+ 蚂蚁线可视化 |

**canvas2d 相对 Skia 的短板（诚实）**：无形态学（选区描边靠近似）、无 RuntimeShader（自定义滤镜要自写 JS 卷积）、笔刷观感与 Skia 有出入。这三样是 P2 上 Skia 的理由，不是 P0 的阻塞。

## 三、schema 扩展（约 8 行，栅格≡image 同构）

```ts
const WmRasterContent = z.object({
  kind: z.literal("raster"),
  assetRef: z.string(),                        // OSS key(生产) / dataURL(编辑器临时)
  authoredWidth: z.number().int().positive(),  // 作图分辨率:判放大失真/重画阈值
  authoredHeight: z.number().int().positive(),
  alphaLocked: z.boolean().default(false),
});
// WatermarkLayerContent 加入 WmRasterContent；ResolvedContent 加 {kind:"raster",assetRef}；
// resolveContent 的 case "raster" 复用 image 分支；重放器把 raster 当 image 一样 drawImage。
```

**与"归一化泛化"的取舍**：矢量层泛化几何，**栅格层只泛化它占的归一化矩形，像素本身按比例双线性拉伸**（放大会糊，接受；导出分辨率下可提示重画）。满画布绘画层用 `sizeMode:"fit_base"`，直接复用 base image 求解路径，几乎零新几何逻辑。doc 存 OSS key，不存 dataURL（上架/交易前必须转存 OSS）。

## 四、分期

**不需 Skia 的快赢（与主线并行，现在就做）**：纯数据 raster 层（schema/solve/render-canvas，验证 z 序 + H5 导出同构）；选区算法层（纯 JS on RGBA）；canvas2d 绘制表面（画笔/橡皮/alpha lock/模糊/ColorMatrix）。**覆盖客户"所有打法都需要"的选区 + 绝大部分绘画，且完全不依赖 Skia——性价比最高。**

**P0（画师最小闭环，纯 canvas2d，H5 可用）**：透明栅格层 + 画笔 + 橡皮（离屏隔离）+ 按不透明度选区 + 选区内移动/删除 + 矩形框选 + 蚂蚁线 + 画布缩放平移 + 撤销（doc 级 + 笔级命令栈）。

**P1**：alpha lock（source-atop）+ 选区描边 + 套索 + 魔棒 + 羽化 + 高斯模糊/ColorMatrix 调色 + 剪贴蒙版进图层面板 + 文件夹/彩色层。

**P2（上原生）**：引 `react-native-skia 2.6.x` 的 `paint-surface.native.tsx`（补 RuntimeShader 自定义滤镜、压感纹理笔刷）；评估 `ResolvedDoc→Skia` 统一重放器（补原生高清导出 + 原生 mixBlendMode）；软选区/选区布尔运算。

**撤销贯穿**：doc 级栈（现有 past/future，一次进出画笔 = 一步 undo）+ paint mode 内笔级命令栈（存 strokes，undo=重放剩余笔，省内存）。**严禁"每步整层 bitmap 快照"**——大画布必 OOM。

## 五、核查修正（7 条，均 nuanced/confirmed，无证伪）

- #1 nuanced：H5 canvas2d 能等价复刻画笔/橡皮/alpha lock/滤镜"零 WASM 绕开大陆"——但无形态学（选区描边需近似）、无 RuntimeShader（自定义滤镜需自写 JS 卷积）、笔刷观感有出入。MediBang 级压感纹理需 P2 Skia。
- #2/#3 nuanced：栅格作为有序 image 层进 doc，z 序/混合天然正确；schema/solve/导出各改 <10 行（但需按 kind 分支进 paint mode）。
- #4 confirmed：skia 2.6.x × reanimated 4.3 × RN 0.85 × React 19 可协作（原生阶段用）。
- #5 nuanced：橡皮 Clear/alpha lock SrcATop 必须在**每层独立离屏**内才正确，这套"离屏图层 + 按 z 序合成"要自己写。
- #6 nuanced：栅格撤销用命令栈 + 周期检查点 + 步数封顶控内存。
- #7 nuanced：选区纯 JS（readPixels/getImageData）两端复用、与引擎解耦。

> 注：本轮 compat 调研 agent 返回了占位内容；版本/兼容结论以 paint/selection 报告 + verdict #4 为准（已交叉核对，可靠）。
