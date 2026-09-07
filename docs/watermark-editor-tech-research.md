# 水印编辑器(水印坊)技术方案调研

> 文档角色（2026-09-07）：历史研究材料，仅保留设计背景；其中范围、进度、外部版本及商业判断未在本轮复核。当前需求见[一期基线](prd-v1.md)，实现见[开发现状](project-status.md)，实施以[路线图](roadmap.md)为准。

> **续篇**:范围已从"水印工具"升级为"图层合成级类 PS 编辑器 + 动作式流程 + 流程交易市场",详见 [watermark-flow-marketplace-plan.md](./watermark-flow-marketplace-plan.md)(含商业定位判断与 8 条关键论断核查)。本文是编辑器底层选型的地基,续篇在此之上展开。

> 调研日期:2026-07-07 · 方法:6 路并行调研(代码库/rn-skia/DOM Canvas 库/现成 SDK/导出管线/竞品交互)→ 架构综合 → 7 条关键技术论断逐条对抗式核查(一手资料:官方文档、WebKit/RN/RNGH 源码与 issue、npm/GitHub API 实测)。
> 需求:类 PS 的打水印工具 —— 上传图片、多图层(文字/图片/形状/平铺)、移动缩放旋转透明度混合模式、模板、撤销重做、高清导出;融入现有「潮汐少女」UI 体系;对应 roadmap Phase 4「显性水印(水印坊)」。

---

## 一、结论(TL;DR)

**编辑态不引入任何画布引擎;「模板 JSON」是唯一事实源;导出分两级,正式成品走服务端管线并与隐形取证盲水印共线。**

1. **编辑器交互层用纯 RN 原语自研**:View / expo-image / Text / react-native-svg 分层渲染 + gesture-handler(≥2.31.2,lockfile 已满足)+ reanimated 做 StickerView 式贴纸手势。H5 与未来原生双端**同一套代码,原生二期迁移成本≈0**。
2. **图层数据模型放 `packages/shared`**:zod 定义 `WatermarkDoc/WatermarkLayer`,坐标 0~1 归一化,预览/导出/服务端重放都是「同一份 JSON × 目标分辨率」的纯函数重放。
3. **导出分级**:MVP 期 H5 用浏览器原生 Canvas 2D 离屏合成(零新依赖,按*面积*而非长边做上限探测);正式成品期切到 `NestJS + BullMQ → Node worker(@napi-rs/canvas 高清重放)→ Python worker(blind_watermark 嵌 64bit 溯源指纹)→ OSS/CDN`——与 `services/worker/README.md` 既有规划完全重合。
4. **不采购、不引入**:不买 Polotno($2,490/年起,blendMode 未暴露 + 大陆 license 联网校验风险)和 CE.SDK(~$13k/年);不引入 react-native-skia(H5 首屏 canvaskit.wasm ~3.2MB gzip + 中文字体,大陆自托管工程成本高);不走 Konva+WebView(原生期要养两套交互栈)。
5. 唯一 MVP 新增依赖:`expo-image-picker`(Web 自动降级 file input);原生打包期再加 `react-native-view-shot`(离线兜底截图导出)。

---

## 二、候选路线对比

| 维度 | **纯RN分层+服务端导出(推荐)** | react-native-skia | Konva/react-konva + WebView | Polotno SDK | CE.SDK |
|---|---|---|---|---|---|
| H5 首屏额外资产 | ~0(仅中文字体子集) | canvaskit.wasm ~3.2MB gzip + 字体 | konva ~53KB gzip | 中(纯 JS) | WASM 数 MB |
| 原生二期成本 | **≈0,同一套代码** | 低(同套代码,需真机压测) | 高:WebView 壳 + postMessage 桥长尾坑 | 高:WebView 壳 | 中:有 RN SDK 但按平台计价 |
| 混合模式 | H5 ✅(RNW 透传 CSS,已实测);Android 原生有 open bug,需降级(见 §5.1) | 31 种最全 | globalCompositeOperation 全集 | **官方未暴露,需 hack** | 完整 |
| 高清导出 | 服务端为主,H5 Canvas 降级 | 离屏 Surface(有内存崩溃案例) | 服务端 Node 重放可行 | polotno-node | 内置 |
| 与取证盲水印协同 | **同一条 BullMQ 管线** | 可,但取证仍应在服务端 | 可 | 可 | 弱 |
| 选中框/Transformer | 自研(有 StickerView 事实标准范式) | 自研 | Konva.Transformer 现成 | 现成 | 现成 |
| 货币成本 | 0 | 0 | 0 | $2,490/年起 + 大陆校验风险 | ~$13k/年起 |

关键裁决理由:

- **编辑态本质是「若干个带 transform 的矩形做手势交互」**,RN View 树完全胜任;画布引擎只在「栅格化」那一刻有价值,而栅格化的正确归宿是服务端(取证盲水印必须在服务端、最终分辨率、压缩前嵌入,密钥不能下发前端)。为编辑态引入 WASM/WebView 是为 5% 的需求付 95% 的成本。
- Lumio 的 H5 是 **react-native-web 工程而非 react-dom 工程**:引入 react-konva 意味着编辑器变成 `.web.tsx` 专属,原生端必须另起炉灶,直接违反「不堵死原生路」约束。
- 现成编辑器 SDK 里 tui.image-editor 已停更近 3 年,tldraw 商业 license,均排除;vue-fabric-editor 仅作功能清单参考。
- skia 保留为远期演进可能(数据模型与渲染器分离,未来任何一端可替换渲染器),**不预付成本**。

---

## 三、推荐架构

### 3.1 总体分层(数据与渲染严格分离)

```
┌─ packages/shared ──────────────────────────────────────────┐
│ WatermarkDoc / WatermarkLayer zod schema(唯一事实源)        │
│ 归一化坐标 0~1;blendMode/fontId 白名单枚举;显式断行           │
└──────┬─────────────────────────────────────┬───────────────┘
       │                                     │
┌─ apps/mobile(编辑与预览)─────────┐   ┌─ services(成品导出,Phase 4)────────┐
│ store/watermark-editor.ts (zustand) │   │ api: POST /exports {docJSON,size}   │
│  doc / selectedId / past[]/future[] │   │  → BullMQ renderQueue               │
│ 预览渲染器: <LayerView> RN 原语      │   │ worker(Node): @napi-rs/canvas       │
│  View+expo-image+Text+Svg           │   │  按 doc 逐层高清重放(sharp 只做 IO)  │
│  transform ← reanimated sharedValue │   │  → watermarkQueue                   │
│ 手势层: gesture-handler 状态机       │   │ worker(Python): blind_watermark     │
│ 导出器接口 Exporter(可替换):        │   │  嵌 64bit traceId → OSS/CDN         │
│  · h5-canvas.ts(Canvas2D, MVP)     │   └─────────────────────────────────────┘
│  · server.ts(调 /exports, 三期)     │
└─────────────────────────────────────┘
```

原则:**预览渲染器和所有导出器都是 `(doc, 目标尺寸) → 像素` 的纯函数重放**,375px 预览与 4000px 成品逐层几何一致。

### 3.2 模板 JSON schema 草案(shared 五件套惯例)

```ts
const WatermarkBlendMode = z.enum(["normal","multiply","screen","overlay",
  "darken","lighten","color-dodge","color-burn","hard-light","soft-light",
  "difference","exclusion"]); // CSS mix-blend-mode ∩ Canvas2D gCO ∩ RN mixBlendMode 交集

const LayerBase = z.object({
  id: z.string(), name: z.string().optional(),
  transform: z.object({ x: z.number(), y: z.number(),      // 0~1 归一化(锚点=包围盒中心)
    scale: z.number().positive(), rotation: z.number() }), // 弧度
  opacity: z.number().min(0).max(1), blendMode: WatermarkBlendMode,
  locked: z.boolean().default(false), hidden: z.boolean().default(false),
});

const WatermarkLayer = z.discriminatedUnion("kind", [
  LayerBase.extend({ kind: z.literal("text"),
    text: z.string(), lines: z.array(z.string()),          // 显式断行,禁止渲染端重排(跨端度量一致性的关键)
    fontId: FontId /* 自托管字体白名单 */, fontSize: z.number(), // 相对画布高度归一化
    color: z.string(), letterSpacing: z.number().default(0),
    stroke: z.object({ color: z.string(), width: z.number() }).optional() }),
  LayerBase.extend({ kind: z.literal("image"), assetKey: z.string() }),
  LayerBase.extend({ kind: z.literal("shape"),
    shape: z.enum(["rect","circle","line","arrow"]),
    fill: z.string().optional(), stroke: z.string().optional() }),
  LayerBase.extend({ kind: z.literal("tile"),               // 平铺水印:一等公民(画师刚需)
    content: z.union([TextContent, ImageContent]),
    angle: z.number().default(-Math.PI/6),                  // 默认 -30°
    gapX: z.number(), gapY: z.number(), stagger: z.boolean().default(true) }),
]);

const WatermarkDoc = z.object({ id: z.string(),
  canvas: z.object({ width: z.number(), height: z.number() }), // 原图像素尺寸
  sourceImage: z.object({ assetKey: z.string() }).optional(),
  layers: z.array(WatermarkLayer),                          // 数组序 = z 序
  version: z.literal(1), updatedAt: z.string() });
```

同步:`types.ts` 加 z.infer、`labels.ts` 加中文文案、`mock.ts` 给现有 `WatermarkTemplate`(schema.ts:311)补可选 `doc` 字段。既有实体直接复用:`Entitlement.traceId`、`FileVariantKind.watermarked_preview / traced_original`、`CopyrightCase.matchedTraceId`。

### 3.3 编辑态渲染与手势(StickerView 事实标准)

- 底图 expo-image(降采样 ≤2048 长边);每图层一个 `<LayerView>`:Animated.View 承载 transform(手势期间 sharedValue UI 线程直驱,**onEnd 才写回 zustand + 入历史栈**)。
- 手势状态机:点选中 → 单指移动 / 双指缩放旋转(Simultaneous)+ 右下角「缩放旋转合一柄」(热区外扩 ≥44pt)+ 左上删除柄;吸附:居中/边缘参考线 + 0/45/90° 角度吸附(剪映同款);双击文字层 → **全屏浮层输入**(不做画布内联编辑,规避 IME 坑,醒图/剪映同方案);点空白取消选中。画布级双指缩放与图层级手势按「是否有选中层」分流。
- **画布容器严禁有 ScrollView 祖先**(RN#49935:ScrollView 内 mixBlendMode 失效,iOS 永久不混合)——画布平移缩放全部用 gesture-handler + transform 实现。
- 缩放/旋转一律**以图层自身中心为锚点**,不消费 focalX/anchorX(RNGH 2.x web 端为窗口坐标,与原生不一致,3.0 才修复,见 §5.3)。
- 撤销/重做:手势 onEnd 提交快照;模板套用/删除等复合操作事务合并为单条历史。

### 3.4 导出管线

- **H5 导出器(MVP)**:canvas-size 运行时二分探测上限 → 按 **面积 ≤16,777,216 px**(iOS ≤17)/ **≤67,108,864 px**(iOS 18+,探测自动放宽)建一次性离屏 canvas 逐层重放(文字 fillText/strokeText + document.fonts.load 就绪的同一套自托管子集字体;混合模式 globalCompositeOperation;平铺循环绘制)→ toBlob → 用完 `canvas.width = 1` 释放。注意 DPR 陷阱:不要拿 CSS 尺寸 × dpr 直接建 canvas。
- **服务端导出器(三期)**:`api.createExport(doc, size)` → NestJS 用 shared 同一份 zod 校验 + doc 哈希去重 → renderQueue;Node worker 用 `@napi-rs/canvas` v1.x(GlobalFonts.registerFromPath 注册**与前端同一份**字体文件)重放 → sharp 只做解码/EXIF 矫正/压缩 IO → watermarkQueue → Python bullmq worker 用 blind_watermark 嵌 64bit traceId → OSS → 客户端 react-query 轮询/SSE。
- 字体策略:全线自托管 OFL 字体(思源黑体等),前端 fonttools 子集化(几百 KB/字重),服务端注册全量同名文件;**每个字重独立静态字体文件 + 唯一 family 名**(可变字体 font-weight 在 @napi-rs/canvas 未实现);模板存显式断行 + 绝对变换,**绝不让服务端重新排版**。

---

## 四、与现有代码的集成点

| 位置 | 动作 |
|---|---|
| `apps/mobile/src/app/(tabs)/watermark.tsx` | 主入口:「水印坊」Tab 现有「文字水印/LOGO 水印」卡片和模板网格全是无 onPress 的死按钮,接 `router.push("/watermark/editor?kind=…&templateId=…")` |
| `apps/mobile/src/app/watermark/editor.tsx`(新建) | 编辑器全屏页(fullScreenModal 转场),与 tabs group 的 `/watermark` 不冲突 |
| `apps/mobile/src/store/watermark-editor.ts`(新建) | zustand:doc/选中/past-future 历史栈;草稿 persist + `lib/storage.ts` appStorage |
| `apps/mobile/src/lib/api.ts` | 已有 `getWatermarkTemplates`;新增 `saveWatermarkTemplate / getMyWatermarks / createExport / getExport` 接缝(mock 先行,后端接上时 UI 不动) |
| `packages/shared/src/schema.ts` | §3.2 schema,五件套同步 |
| `components/kit.tsx` + `theme/tokens.ts` | GlassCard(图层抽屉/属性面板)、GradientButton(导出 CTA)、Pill/IconButton(工具条)、useTokens 语义色 |
| `app/community/compose.tsx` | 二期入口:九宫格图片加「打水印」操作,成品写回 images;顺带用 expo-image-picker 替换 picsum mock |
| `app/backpack.tsx` | 「给已购作品加水印」选图入口(useGacha.owned / api.getEntitlements) |
| `services/api` / `services/worker`(现为空壳) | Phase 4 落地 /exports + render/watermark 双队列,与两个 README 既有规划(「显性水印合成、隐形盲水印嵌入/提取」)完全重合 |

图片上传现状:**全仓库无任何真实选图/上传代码**(compose 用 picsum mock),编辑器需自带 `expo-image-picker` 接入。

---

## 五、关键论断核查结果(对抗式验证,7 条)

> 每条由独立核查 agent 以「尽力证伪」立场用一手资料复核。结论:无一条被整体推翻,但多条有重要限定,已折入上文方案。

### 5.1 混合模式跨端 —— H5 成立,Android 原生有实锤 bug
- ✅ RNW 0.21.2(本仓库 node_modules 实测 SSR):style 里的 `mixBlendMode` 原样透传为 CSS `mix-blend-mode`,无白名单(注意:**非文档化行为**,升级 RNW 需加视觉回归)。
- ✅ CSS mix-blend-mode 与 Canvas globalCompositeOperation 共用 W3C Compositing Level 1 同一套公式 → H5 预览与 Canvas 导出规范级一致。
- ❌ **Android 原生**:RN#55605(open,2026-02 仍有人复现)Image/Text 的 mixBlendMode 完全不生效,0.85 分支无修复记录 → 原生打包期 Android 混合模式图层降级为「仅导出可见 + 预览角标提示」,或验证「blend 挂包裹 View」绕法。
- ⚠️ expo-image 并非 RN 核心 Image,其原生 view config 是否透传 mixBlendMode 未验证;需要原生混合的图片图层考虑用核心 Image。TS 侧 ImageStyle/TextStyle 类型缺 mixBlendMode(#52957),需断言。混合模式走内联 style,不要依赖 NativeWind 类。

### 5.2 iOS Canvas 上限 —— 按面积计,384MB 配额已成历史
- ✅ WebKit 源码证实:单 canvas 上限是 **width×height 面积**(iOS ≤17:16,777,216 px;iOS 18.0 起:67,108,864 px,即 8192×8192 等效;2026-07 main 分支未再变),超限**静默失败**(控制台警告 + 白图,不抛异常)。微信内置 WKWebView 随系统同规则。
- ⚠️ 「384MB 总配额」仅在 iOS ≤16 存在(实为 ramSize/4);**iOS 17 起已删除**,取而代之的是页面通用内存约束 → 超用直接 jetsam 崩页,更不可预警。服务端导出为主的结论**更加成立**。
- → MVP cap 口径:面积而非长边;canvas-size 运行时探测,iOS 18+ 自动享受 8192² 等效上限。

### 5.3 gesture-handler web 端 —— 成立,但需版本与设计双重规避
- ✅ 2.31.2(pnpm-lock 已锁定)web 实现完整含 Pan/Pinch/Rotation + Race/Simultaneous 编排,默认 touch-action:none,页面滚动不劫持画布。
- ⚠️ 2.31.0/2.31.1 有 pinch/rotation 状态机 bug(2.31.2 修复)——**勿让依赖解析回退**;全部 2.x 的 focalX/anchorX 在 web 是窗口坐标(3.0.1 才修复,未回迁)→ 已在 §3.3 规避(图层中心锚点);2.x web 端双指抬一指即结束手势 → 会话式增量设计(onStart 记 base,onEnd 提交)不受影响;多指手势必须真机浏览器验收(DevTools 模拟无效)。

### 5.4 @napi-rs/canvas —— 证实可用,附 5 条工程约束
- ✅ v1.0.2(2026-06-30)活跃,周下载 ~1100 万,Skia 引擎跟随 Chrome,26 个混合模式全集,GlobalFonts CJK 注册可用,4000² 远低于其 5.37 亿像素上限。
- 工程约束:① 前端固化断行与每行坐标,服务端只逐行 fillText;② 度量只用 TextMetrics.width,禁用 actualBoundingBox*(fallback 字形下不可靠,#831);③ 每字重独立静态字体文件(#1164/#1165);④ 容器显式注册全部字体含 emoji(#731),基础镜像用 Debian 系 glibc ≥2.18,避开 Alpine/musl 的 AVX 要求(#1117);⑤ 上线前做同 JSON 双端渲染像素 diff 冒烟并进 CI。

### 5.5 BullMQ 跨语言 + blind_watermark —— 管线成立,取证边界要对齐产品
- ✅ pypi `bullmq` 为官方包(2.25.2,2026-05,活跃),与 Node 共用同一套 Lua 脚本,「Node 生产 → Python 消费」是官方支持场景,无需 HTTP 桥。
- ⚠️ Python 侧功能子集:无 repeatable/priority/事件监听/重试编排 → Python 只做纯 worker,调度全在 Node 侧;Node/Python 包版本成对锁定,升级跑互操作冒烟。
- ⚠️ blind_watermark(MIT,14k star,DWT-DCT-SVD):**半盲**——提取需已知 wm_shape 与双密码;「截图+缩放」复合攻击需先 estimate_crop_parameters/recover_crop 恢复再提取 → 架构里必须持久化每张已嵌成品(或原始尺寸+定位模板),**不能宣传「任意截图直接可查」**;发版已停 3 年,fork 固定版本自管;上线前跑真实攻击矩阵(微信压缩/双端截屏/50-200% 缩放/JPEG q60-80/亮度滤镜)测 64bit 提取误码率,不达标则切腾讯云数据万象 / 阿里云 IMM 托管盲水印(有商业 SLA,前者每月 3000 张免费额度)兜底。

### 5.6 「现有依赖已覆盖编辑态」—— 成立,两处表述修正
- ✅ 编辑态核心(多层变换/图层面板/撤销重做)确被现有依赖覆盖;expo-image-picker web 降级成立(但 web 端无 allowsEditing 裁剪,产品别依赖)。
- ⚠️ 「唯一新增依赖」表述过强:原生期导出需 `react-native-view-shot`(仅截图工具,不算渲染引擎)或走服务端;reanimated web 为纯 JS 实现(官方自认性能弱于原生),重手势页面需真机 H5 压测;**平铺层大实例数性能无一手数据,需 spike(实例数上限 ~200 保护)**。

### 5.7 skia wasm 体积论断 —— 未完成核查(核查 agent 触发会话限额)
- 该论断只涉及**被否决的备选方案**(skia 路线的 H5 成本),不影响推荐方案成立。数字(8.07MB 裸 / ~3.2MB gzip)来自调研报告实测,未经独立复核,引用时注意。

---

## 六、分期落地计划

### 第 0 周 · 两个一票否决型 spike(各 0.5~1 天)
- **S1 混合模式 H5 真机验证**:react-native-web 浏览器端 multiply/screen/overlay 叠图 vs Chrome Canvas 结果比对(RNW 透传已被 SSR 实测证实,此处补真机渲染确认);Android 原生已知不可用(§5.1),预期直接按降级设计。失败 → 混合模式整体移出 MVP,预览标注「导出后生效」。
- **S2 H5 Canvas 导出压测**:iPhone(iOS 16/17/18)Safari + 微信内置浏览器,4000×3000 底图 + 20 图层重放导出,验证面积探测 cap 策略与白图率;顺带压平铺层 200 实例的编辑态帧率。

### MVP(第 1~5 周,1 前端,约 4~5 人周)
| 项 | 内容 | 估时 |
|---|---|---|
| 数据层 | shared 五件套扩展 + store(撤销重做/草稿 persist) | 3 天 |
| 画布与手势 | 分层渲染器 + StickerView 状态机(移动/双指缩放旋转/角柄/删除/吸附) | 6~8 天 |
| 图层类型 | 文字(字体白名单/颜色/描边/浮层输入)、图片(logo/签名)、**平铺层**(角度/间距/交错,默认 -30°/30% 透明) | 4 天 |
| 面板 UI | 底部工具条 + GlassCard 图层抽屉 + 属性滑杆(潮汐少女体系) | 3 天 |
| 模板 | 官方预设 6~10 个(平铺ID型/角标型/骑缝型/禁二传声明型)+「存为我的水印」 | 2 天 |
| 导出 | h5-canvas 导出器(DPR/字体就绪/面积探测/释放)+ 预览vs导出一致性回归 | 3 天 |
| 入口接线 | watermark tab 死按钮激活、expo-image-picker | 1~2 天 |

MVP 不做:混合模式(视 S1)、形状层、曲线文字、批量、原生端导出。

### 二期(第 6~9 周,约 3 人周)
混合模式(含导出对齐)、形状层、锁定/隐藏、多选对齐、compose 发帖入口回写、字体子集化管线(fonttools,OFL 入库)、Canva 式滑杆曲线文字(可选)、贴纸素材库 + 扭蛋 IP 素材联动(差异化)。

### 三期 · 服务端管线(与 roadmap Phase 4 合并,后端 2~3 人周 + 前端 0.5 人周)
NestJS `/exports` + renderQueue(Node @napi-rs/canvas,§5.4 五条约束)→ watermarkQueue(Python blind_watermark,§5.5 约束,可先接腾讯云 CI 灰度对比)→ 攻击回归测试集进 CI → 前端 Exporter 切换(服务端为主,H5 降级保留);「高清原图导出」可作付费/会员点位。

### 四期 · 原生双端(打包期,前端 ~1 人周)
编辑器代码零迁移;导出默认服务端,离线兜底评估 react-native-image-marker(活跃维护)/react-native-view-shot;回归重点:真机手势帧率、Android mixBlendMode 降级表现、键盘浮层。

**总量级**:MVP 约 5 周(单人);到「含取证水印的服务端成品导出」全链路约 9~12 周。

---

## 七、风险清单(按概率×影响)

1. **平铺层编辑态性能**(中×中):无一手数据,S2 spike 前不承诺;保护措施:实例上限、预览降密度、导出全密度。
2. **Android 原生混合模式**(高×低):已知 open bug,按降级设计,不阻塞 H5 发布。
3. **盲水印「截图+缩放」复合攻击提取率**(中×高,产品卖点相关):恢复流水线 + 攻击回归集 + 云厂商兜底,三层防线;**提前与产品对齐宣传口径边界**。
4. **预览(DOM 文本)与服务端(Skia)文字度量微差**(高×低):显式断行 + 中心锚点 + 像素 diff CI 把误差压到包围盒级。
5. **RNW mixBlendMode 透传是非文档化行为**(低×中):升级 RNW 加视觉回归用例。
6. **reanimated web 纯 JS 性能**(低×中):S2 真机压测;手势期间只动 transform 不触发 re-render 已是最优路径。

---

## 附录 · 竞品要点(2026-07 调研)

- 交互事实标准(醒图/剪映/Canva 移动端):单指移动 + 双指缩放旋转 + 右下角合一柄 + 吸附参考线 + 底部工具条二级面板 + 抽屉式图层列表(兜底入口,画布直选是主路径);文字编辑一律全屏浮层。
- 画师圈水印习惯 → 功能硬要求:**满屏斜向平铺(-30°~-45°,透明度 10-20%)是防盗强度最高且最普遍的样式,必须做成一等公民图层类型**;单水印透明度最佳 25-40%;「存为我的水印」是留存关键(画师水印是长期固定资产);「禁二传/无断转载」声明模板;骑缝压主体防 AI 抠除。
- 开源参考:vue-fabric-editor(7.9k★,功能清单最全可抄)、blind_watermark(14k★)、react-native-image-marker(363★,2026-07 仍活跃,原生兜底)、tui.image-editor(已停更 3 年,勿选)。
- 差异化机会:把用户抽到的扭蛋头像/角色做成官方贴纸素材——竞品没有的 IP 联动。
