# 水印坊 P2 升级方案:图层合成级类 PS 编辑器 + 动作式流程 + 流程交易市场

> 文档角色（2026-09-07）：历史研究材料，仅保留设计背景；其中范围、进度、外部版本及商业判断未在本轮复核。当前需求见[一期基线](prd-v1.md)，实现见[开发现状](project-status.md)，实施以[路线图](roadmap.md)为准。

> 调研日期:2026-07-07 · 本文是 [watermark-editor-tech-research.md](./watermark-editor-tech-research.md) 的续篇。
> 上一篇解决"要不要画布引擎"(结论:不引入,纯 RN 分层 + WatermarkDoc JSON 单一事实源)。本篇解决用户确认的升级范围:①把编辑器补齐到**图层合成级类 PS**(A+B 档,不上 Skia)②商店卖**PS 动作式流程**(回放到买家任意新图)③建**流程交易市场**。
> 方法:6 路并行调研 → 架构综合 → 8 条关键论断逐条对抗式核查(一手资料:RN 0.85.3 源码、WebKit/RNGH issue、Apple 2026-03 开发者公告、Etsy/Creative Market 实况、blind_watermark LICENSE)。**其中 2 条被证伪、6 条有重要限定,已折入下文。**

---

## 零、给决策者:先读这三句

1. **技术地基是对的且有护城河**:声明式参数化流程(不是命令录制)+ 服务端重放 + 盲水印溯源,与上一篇的 WatermarkDoc 归一化架构一脉相承,能兑现"一套流程套到买家任意图"。
2. **但"卖水印"这个定位会杀死它**:核查证据显示——"加水印"功能在中国大陆 C 端付费意愿极低(高频付费点是"去水印");可交易的从来是**省事的自适应 + 好看的风格 + 创作者品牌/IP**。方向要重定位为"**创作者风格/特效流程市场,水印溯源是附赠护城河**",并在投入服务端重放+结算全链路前,**先做一次真实的国内付费意愿验证**。
3. **两个工程强承诺要降级**:PS 功能做不到"三端逐像素一致"(只能感知级一致);"流程 JSON 永不下发"这个防盗护城河**会在编辑态/购买前试跑处漏水**,真实定位是"抬高转卖成本 + 法律取证",不是"技术上不可能"。

---

## 零点五、已确认的产品工作流(2026-07-07 与用户对齐)

- **流程性质:大多数是"可自动套用的风格流程"**(做一次、卖多次、系统按声明式配方泛化套用),MVP 聚焦此形态;少数"针对每张图人工精修"的需求可作后续"引导式步骤/卖家代打"补充,不进 MVP。
- **卖家(创作者)制作工作流**:上传**一个或多个水印素材图**(logo/签名/纹理/装饰)→ 用类 PS 编辑器**反复调整**(图层顺序、明暗、叠加方式=混合模式如正片叠底、复制、合并)→ 保存为可复用流程。所以编辑器必须支撑"反复精调"(撤销重做、多图层、混合模式、复制/合并),这正是本方案保留 A+B 档的理由。
- **买家使用**:上传**目标图**(自己的头像/作品)作为底图槽位 → 一键套用已购流程 → 合成出成品。
- **防盗算法是"客户之外"的平台层**(用户明确):盲水印溯源在服务端导出末段由平台**自动注入**,卖家和买家都不可见、不可控、不可编辑——对应 §2.2 的"系统注入槽位"和 §5.2 第 1 层,位置在服务端 worker。
- **⚠️ 一个待确认的技术边界——"明暗"调整**:若指**不透明度 / 染色(tint) / 靠混合模式压暗提亮**,属 A 档,纯 RN 编辑态可做;若指**真正的亮度/对比度/曲线调色**,属 C 档位图调色,与上一轮"不上 Skia"的选择冲突——需按"编辑态近似 + 导出/服务端精确"双渲染处理,或单独评估是否为该功能局部引入渲染能力。落地前需明确卖家对"明暗"的真实预期。

---

## 一、商业可行性与定位(最重要,先于技术)

### 1.1 核查修正后的真实图景

综合报告初判"卖水印流程作为主营不成立",核查 #1 用一手证据做了**部分反证**,最终图景是:

- **"卖加水印流程/动作"在西方创作者市场是既有可交易商品,先例明确**:Etsy 有"Watermark Photoshop Action"独立类目;一款"Photoshop Script for Batch Watermarking"评分 5.0、34 条评价(真实复购);Medialoot / Creative Market / Envato Elements 均售水印 Action。摄影师卖"signature look"调色预设包(一键套用、明确定价)更是验证成熟的付费品类。所以"录制一套可复用、能应用到任意新图的工作流并售卖"这个**商品形态本身成立**。
- **但中国大陆 C 端是另一回事**:小红书/知乎语料显示国内高频付费转化集中在"**去**水印"(批量去水印开会员);"**加**水印"在国内消费端更偏免费工具 + 一次性 logo 模板买断,而非订阅式/可泛化的动作流程。
- **结论**:方向不归零,但**定位错了就冷启动失败**。能卖钱的是"省事的自适应 + 好看的风格化 + IP/创作者品牌",这三样恰好与 Lumio"原创头像扭蛋 + 社交"天然契合。

### 1.2 让它成立的四个设计决策

1. **改名重定位(最关键)**:不叫"水印流程市场",叫"**创作者特效/风格流程坊**"。水印溯源是**附赠的隐形护城河,不是卖点**。卖点是"把我的扭蛋头像一键做成 XX 画师风格 / XX IP 联名框",与扭蛋 IP 生态成飞轮:画师上架流程 → 用户一键出图炫耀 → 社区传播 → 反哺扭蛋。
2. **商品梯度按已验证需求排**:① 好看的风格化样式流程(渐变+描边+投影+纹理+排版,最接近已验证需求)→ ② IP/联名流程(最高溢价、可限量、可扭蛋化)→ ③ 真·自适应智能流程(长期技术壁垒)。
3. **详情页强制"用买家自己的图试跑一次"**(限次 + 带预览水印):直接掐掉 preset 行业头号差评"promo 惊艳、套自己图失望"。
4. **阻断性验证**:上马服务端重放 + 结算全链路**之前**,在国内目标用户做真实访谈 + 小范围付费测试,回答"为可复用的加水印/风格流程付费的意愿与价位"。若为负,先收缩为"编辑器 + 一次性模板售卖"(低工程投入)再迭代,不要直接建全链路。

### 1.3 护城河的诚实定位(核查 #3 修正)

- **"流程 JSON 永不下发前端"是真实的结构性优势**:竞品 .atn/.xmp 是"文件即源码"(公开工具可无损逆成 JSON),文件一旦到买家手里必然可转卖;Lumio 把逻辑留服务端,消灭了这一整类攻击面(与 Figma 收紧卖文件、只放开卖 Plugin 同方向)。
- **但它会漏水,别过度宣传**:①编辑态/"购买前试跑实时预览"必然要把部分流程逻辑放到客户端 bundle(RN/JS 可逆向),护城河在此处漏;②合法买家可对自有流程跑海量图 + 黑盒功能克隆,而功能克隆在中国走著作权几乎无解(思想/表达二分),只能靠反不正当竞争 + 商业手段。
- **修正话术**:删掉"消解 90%防盗"这类不可证话术。护城河真实作用是"**抬高转卖/克隆成本 + 法律取证**",商业壁垒最终要靠**社区网络效应 + 创作者分成锁定 + 持续更新**,不能只押技术。

---

## 二、动作式流程:数据模型与回放引擎

### 2.1 裁决:声明式参数化配方,弃命令序列宏

四家参照的本质裁决:PS Actions/.atn = 命令序列(坐标默认绝对像素),官方明说"standard actions 无法处理不同尺寸文档"——**换尺寸就崩,是反面教材**;GIMP 只有声明式脚本、显式把尺寸当参数;能跨尺寸的系统(imgproxy gravity 语义锚点、Canva Autofill 命名槽位)全是记"要什么效果"而非"怎么做"。

**决策**:对外交付/交易/回放的是**声明式参数化图层树**;命令流仅作编辑器**私有的 undo/redo**,"保存为流程"时 compile 成声明式配方。对应 tldraw 的 `session`(本地 UI 态)vs `document`(可交易资产)分离。买家一键套图**根本不重放卖家命令**,只把自己的图/ID 代入配方重算。

命令序列范式的致命缺点(为何弃):`merge`/`rasterize` 中间态绑死当时像素尺寸换宽高比无法重算;命令集 = 无限攻击面的版本契约;三端(H5/原生/worker)都要实现同一套命令解释器逐条对齐;不可静态校验。声明式全部规避,契约是有限的图层树 schema。

### 2.2 schema(承载/扩展上一篇 WatermarkDoc,五件套新建于 packages/shared)

```
// 单图层(Doc 与 Flow 共用) —— 全归一化 + 双锚点(Figma constraints)
Layer = {
  id, type: "image"|"text"|"group"|"logoSlot"|"textSlot"|"baseImageSlot",
  parentAnchor: {x:0..1, y:0..1},   // 落在底图九宫格哪个位置
  selfAnchor:   {x:0..1, y:0..1},   // 自身哪个点对齐到该位置
  offset:       {x, y},             // 相对短边归一化边距
  sizeMode: "relativeToShorterEdge"|"relativeToWidth"|"relativeToDiagonal"|"fitBase",
  sizeRatio, rotation, opacity: 0..1,
  blendMode,                        // 挂容器级(见 §4)
  effects: { stroke?, dropShadow?, outerGlow?, gradientFill?, patternFill? }[],
  clipToBelow: boolean,             // 剪贴蒙版=声明标志,不拍平
  locked, hidden,
  children?: Layer[],               // 编组(不真拍平)
  content: {kind:"fixedImage",assetRef} | {kind:"fixedText",...} | {kind:"slotRef",slotId}
}
WatermarkDoc  = { schemaVersion, canvas:{aspectRatioHint?}, layers: Layer[] }  // 不存绝对尺寸
WatermarkFlow = WatermarkDoc + {
  schemaVersion, editorVersion,
  slots: Slot[],                    // 买家可填(Canva Autofill 式命名槽位)
  standardTestSizes: [...],         // 上架体检用的多比例集
  meta: {sellerId, title, coverUrl, price, entitlementKind, ...}
}
Slot = { id, kind:"baseImage"|"text"|"logoImage"|"color", label, required, default?, constraints? }
```

- **固定(卖家资产锁死)**:水印图案/纹理、不透明度、混合模式、B 档效果参数、相对位置/锚点、图层顺序、编组/剪贴蒙版结构。
- **可填槽位(买家输入)**:底图(买家自己的图)、身份文字(ID/昵称)、买家 logo、可选颜色。
- **系统注入(不可见)**:64bit 溯源盲水印,worker 在导出末段嵌,不进 flow、买家不可控。
- **应用 = 零新引擎**:`applyFlow(flow, {baseImage,text,logo}, 目标尺寸)` → 槽位代入生成具体 WatermarkDoc → **复用上一篇已定的 Doc 纯函数重放器** → 像素。

### 2.3 版本前向兼容(交易资产的头号长期风险)

选声明式的最大红利。策略:每个 flow 内嵌 `schemaVersion` 整数(tldraw `.tldr` 模式,load 时跑迁移);读时向上迁移(upcaster 链,存量永不原地改);加可选字段带默认值 = 零迁移函数(应占 95%);目标锁 backward-transitive(当前引擎能读所有历史版本,对永久在架资产是硬要求);能力降级而非报错(废弃效果映射到最近等价 + 保留 `_legacyHints`);CI 放"历史 flow 回归夹具集"每次引擎改动断言不回归。

---

## 三、泛化到买家任意新图(全场最不确定点)

### 3.1 泛化档位:MVP 落 L1 全量 + L2 颜色自适应 + L2 避让纯规则降级

| 档 | 能力 | 定位模型 | 内容感知 | 进 MVP? |
|---|---|---|---|---|
| **L0** | 纯归一化定位 | 0~1 归一 + 覆盖整图 tile | 无 | **必进**(平铺/四角角标,覆盖大多数溯源诉求) |
| **L1** | 语义锚点 + 尺寸自适应 | Figma constraints(9 锚点 + 短边边距)+ 短边/对角线基准 + clamp | 无 | **必进**("泛化到任意图"承诺的真正兑现点) |
| **L2** | 内容感知 | L1 之上叠加 | 颜色自适应 + 主体避让 | **拆开进**(见下) |

### 3.2 L1 核心规则(直接照搬 Figma constraints,数亿用户验证、纯代数)

- 每图层一对 `{horizontal, vertical}` 约束:右下角标 `{h:max,v:max}`、居中 logo `{h:center,v:center}`、顶部横幅 `{h:stretch,v:min}`。九宫格锚点**天然解决宽高比失配大半**(换比例时角标仍贴角、居中仍居中)。
- **尺寸/字号/描边/平铺间距一律按短边 `min(W,H)` 缩放**(人眼对水印占比感锚定在较小维度),每个尺寸量带 `basis` 字段 + 强制 `clamp(minPx, value, maxPx)`(防超小缩略图字号退化、超大图撑爆)。**绝不按宽/高单独缩放**(那正是纯归一化变形的根因)。
- Lumio 水印元素通常 1~5 个,**不需要 Canva Magic Resize 级重排引擎**,约束模型 + 短边缩放即可覆盖绝大多数,且**行为完全可预测、worker 端可 bit 级复现**(溯源出图硬要求,比 AI 智能重排重要得多)。

### 3.3 依赖内容的步骤

- **(a) 颜色随背景明暗自适应(纯 Canvas,强烈进 MVP,性价比最高)**:落点区域下采样 32×32 算 WCAG 相对亮度 `L=0.2126R+0.7152G+0.0722B`,`L>0.5→深色水印`,对比不足加半透明描边/投影。零新依赖,H5 Canvas2D 与 Node napi-rs/canvas `getImageData` 一致复现。采样前先缩图避 iOS canvas 面积上限。
- **(b) 主体避让/骑缝(最难):端侧 ML 不进 MVP,自动检测放服务端**。核查 #7 修正了理由:不是"国内 CDN 不可靠"(自托管一行解决),而是"服务端一次算好、可复用重放管线、避免端侧模型碎片";且原生 RN(Hermes)跑不了 onnxruntime-web。**放开点**:H5 端可选做"端侧自动避让预览"(自托管 onnxruntime-web ~2.5MB brotli + U2NetP 4.7MB,懒加载 + IndexedDB 缓存,不进首屏),作为体验档位;原生端维持"手动框 + 颜色自适应",最终出图统一走服务端。
- **(c) 纯规则降级(MVP 主力)**:主体默认居中假设(水印避开中心 60% 安全区)覆盖 80% 场景零成本;买家手动框主体(3 秒操作,最鲁棒零 ML,作为避让类流程标准兜底)。

### 3.4 两条红线

- **一致性红线**:求解器写成 `packages/shared` 里的纯函数 `solve(recipe, meta)→Doc`,前后端共用同一份 TS 逻辑;内容感知结果(主体框、采样亮度)一旦确定就**固化进 Doc**,服务端按固化 Doc 确定性重放,**禁止服务端重跑可能给出不同结果的检测**(否则付费溯源图与预览不符会干扰盲水印举证)。
- **绝不出废图**:Recipe 每步声明 `required + fallback`,逐层降级链(端侧模型 → 中心安全区默认 → 固定右下角标),每降一级给非阻断提示"已按默认位置放置,可手动微调"。

---

## 四、A+B 档 PS 功能:纯 RN 不上 Skia 的边界(核查 #4 已修正强承诺)

**重要修正**:综合报告说这些功能能"三端所见即所得 + 与导出像素级对齐",核查 #4 **证伪了这个强承诺**。真实契约:各图元 API 存在,但 mixBlendMode 三端是三套不同渲染后端(iOS CoreImage / Android Skia 仅 API29+ / Web CSS),抗锯齿/gamma/预乘 alpha 各异,**只能"感知级一致(SSIM/ΔE 量化)",不能"逐像素一致"**。

判定口径:**S** = 编辑态纯 RN 近似所见即所得;**D** = 双渲染(编辑态近似 + 导出/服务端精确);**X** = 不上 Skia 做不好、劝退。根因:**没有画布就没有任意像素的离屏合成/图层缓冲。**

| 档 | 功能 | 主实现 | 判定 |
|---|---|---|---|
| A | 多图层/排序/锁定/隐藏/编组/复制/对齐分布/不透明度 | RN View 树 + zustand doc | **S** |
| A | **合并图层** | 编辑态用编组代替,真栅格化落导出/服务端 | **D** |
| A | **全套 16 混合模式** | RN 核心 `mixBlendMode`(容器级,非 SVG 节点级) | **S**(避开 ScrollView;Android 仅 API29+) |
| B | 描边(文字/形状) | react-native-svg `stroke` | **S** |
| B | 描边(位图沿 alpha) | 无原生原语 | **D** |
| B | 投影(盒/贴形状) | RN `boxShadow` / SVG `FeDropShadow` | **S** |
| B | **外发光/羽化/模糊** | SVG FeGaussianBlur(**iOS 核心 blur 被禁 / Android stdDeviation>15 封顶**) | **D** |
| B | 渐变填充 / 图案填充 | expo-linear-gradient / SVG gradient·Pattern | **S** |
| B | 剪贴蒙版(硬边) | SVG `<ClipPath>`(iOS Image 需包 `<G>`、Android 不能,写平台分支) | **S** |
| B | 图层蒙版(灰度/羽化) | SVG `<Mask>` | **D** |
| C | 画笔/调色/滤镜/液化 | 需 Skia | **X**(本轮明确不做) |

### 三处硬骨头

1. **合并图层的栅格化归属**:纯 RN 无 `canvas.toDataURL` 离屏合成。**编辑态用"编组"代替"合并"**(doc 里 `type:group,children:[]`,零栅格化、无损、可反悔、跨端一致),真栅格化延迟到导出/服务端。若产品硬要"合并"显式动作:H5 走离屏 Canvas2D 用自己的 doc 重放函数画(**不要用 html2canvas 截 DOM**);原生降级为"不可拆编组 + flattened 标记",导出时 Node worker 真烘焙。原生 view-shot 只能截屏幕分辨率,拿不到 4K 导出级,仅作低清预览。
2. **蒙版**:剪贴蒙版(硬边)`<ClipPath>` 三端稳;图层蒙版(灰度/羽化)撞 blur 跨端残缺,走双渲染。`@react-native-masked-view` 劝退(Android experimental、web 要另装依赖)。
3. **外发光/羽化/模糊两端都残(B 档最脆,不上 Skia 的直接天花板)**:iOS 核心 blur 被官方禁用、Android SVG blur 封顶,"外发光"两端各缺一半,只能 SVG 近似 + 服务端精确的双渲染。

### 一致性策略(核查 #4 修正后)

- **混合模式是容器级属性**,挂 RN View 的 `mixBlendMode`,不是 SVG 节点级(react-native-svg 无 `<feBlend>`,SVG 内部无法做图层间混合)。导出端 H5 Canvas2D `globalCompositeOperation` 与服务端 @napi-rs/canvas 均实现全套 16 种(W3C Compositing Level 1),混合公式可对齐;**偏差来自被混合层各自的渲染差异(模糊/抗锯齿/色彩空间),把偏差预算记在 blur/发光那一侧**。
- **SLA 重定义**:承诺"感知级一致"而非"逐像素一致",用 SSIM/ΔE 建回归基线;**盲水印展示图与成品图必须同源**(展示图 = 成品图降采样 + 显性水印版本,而非另用 RN 预览截图),杜绝渲染差异干扰举证。
- **画布不放进 ScrollView**(RN#49935 至今 open,iOS 内 ScrollView 混合永久失效),用 reanimated + gesture-handler 做平移缩放。

---

## 五、交易市场架构

### 5.1 schema 扩展(最小改动,复用为主;核查 #8 已核对现有地基)

- 枚举:`ProductCategory` 加 `watermark_flow`(或按商业判断叫 `style_flow`);`DeliveryType` 加 `watermark_flow`(语义是应用权/次数/订阅,非文件包);新增 `EntitlementKind = enum(perpetual_unlimited, credit_pack, membership_included)`。
- 审核状态**直接复用现有 `ProductStatus`**(draft→submitted→approved→scheduled→live→paused→removed,已核实完整)。
- 新增实体(照抄已核实的 `GachaPoolVersion` 不可变版本壳):`WatermarkFlow`(元数据壳)+ `WatermarkFlowVersion`(不可变:version/publishedAt/**docStorageKey 留服务端不内联下发**/assetKeys)。
- 扩展 `Entitlement`(已核实缺使用次数):加 `kind/remainingUses?/expiresAt?/flowVersionId?`;已有 `traceId` 复用于成品溯源;`CopyrightCase.matchedTraceId` 复用于盗用反查。
- **可复用地基已核实存在**(核查 #8):`Entitlement.traceId`、`LedgerEntryType` 的 `platform_fee_credit/creator_pending_credit/settlement_paid` 三段科目、`ProductStatus` 状态机、`membership` 的 `monthlyFreeWatermarks/watermarkDiscount`。注意:`FileVariantKind` 实为 **7 值枚举**(不是"四分级",别按恰好 4 个写死 switch),其中 `original_master/preview/watermarked_preview/traced_original` 构成水印链路主线。`WatermarkFlow/Doc` 是**净新增**(五件套全套),不是"扩展已有"。

### 5.2 防白嫖分层(不上重型 DRM;核查 #3 已把话术从"消解 90%"降级)

- **第 0 层(架构级,最高优先级)**:已购流程使用 = "上传新图 → 服务端用已购流程重放 → 只回成品图",流程 doc+素材始终留服务端。这是相对卖 .atn/.xmp 文件竞品的结构性护城河。**但要精确措辞**:仅对"已购流程纯服务端往返"成立;对"编辑态"(卖家自有资产,可接受)和"购买前试跑/预览"**不成立**——试跑要么服务端渲染带可见平台水印 + 限次(不下发 flow),要么不做端上试跑,**切勿让试用功能顺手把 flow 下发到端**。
- **第 1 层(溯源,复用盲水印,定位第二道防线)**:worker 在成品嵌 64bit traceId,`CopyrightCase` 反查。**必须诚实标注局限**:DWT-DCT-SVD 对 JPEG/噪声鲁棒,但对 resize/改宽高比裁剪不鲁棒(核查 #5 确认,轻微裁剪即失效,需配合原始出图尺寸元数据做 `estimate_crop_parameters`+`recover_crop` 复原后再提取)。宣传口径改为"付费出图的侵权取证/追责固证",不写"任意流传副本可反查"。
- **第 2 层(素材保护)**:OSS 私有 bucket + STS 短时签名 URL(900s)+ 防盗链 Referer 白名单。
- **第 3 层(DRM)**:小团队不做,第 0 层已等效"内容不下发"。
- 未购盗用由"使用必须过服务端权益校验"直接拦死(没买就没 Entitlement,worker 拒绝重放)。

### 5.3 预览不泄源 · UGC 审核 · IAP 合规 · 结算

- **预览**:一律服务端生成(官方样例图 + 卖家流程重放),打显性"预览水印" + 降清 + 嵌盲水印。复用 `FileVariantKind`:商店展示 `watermarked_preview`、买家成品 `traced_original`、母版 `original_master` 永不直发。MVP 用 3~4 张静态预览图,视频留后期。
- **UGC 审核(大陆合规硬约束:先审后发)**:`submitted → 机审 → (命中)人审 → approved`,**禁止自动上架**。机审接第三方(阿里云内容安全/网易易盾)。**关键:不只审素材,要审"合成后效果"**(单素材无害但组合成侵权 logo),流程每个素材 + 服务端生成的样例预览成品都送审;加"商标/品牌 logo 库"比对 + 举报入口。worker 加 `flow-audit` 队列。
- **IAP 合规(核查 #6 确认属实且更严)**:苹果 2026-03-15 起大陆抽成 30%→25%(小企业计划 15%→12%);"买流程 → App 内应用"= 解锁 App 内功能,**iOS 必须走 Apple IAP,不能用微信/支付宝**;连小程序内虚拟支付都被苹果收编。**"引向 H5"的唯一合规形态**:用户在浏览器内 H5 站独立完成微信/支付宝购买,资产可在 iOS App 内使用(此时不抽成),但 **iOS App 内绝不能出现任何指向 H5 购买的按钮/文案/价格暗示**,建议对 storefront=CN 条件编译、支付入口代码/文案彻底隔离。结算引擎按渠道分账:H5 渠道无苹果税、iOS-IAP 渠道先扣 25%/12%(不要硬编码 12%,多数按 25% 建模)。
- **结算(TBD,建议)**:平台抽 30%(创作者 70%)起步、阶梯下调(参照爱发电低抽成利冷启动);T+N 冻结期(7~15 天,覆盖退款/盗版申诉)+ 月结;提现走微信支付分账二级商户 + 门槛。账本科目已齐,只需实现状态流转。

---

## 六、集成点(路径均已核对存在)

**现状关键约束**(核查 #8 + repo 调研):`(tabs)` 底栏已满 5 个(加第 6 个挤爆);`mall.tsx` 是**扭蛋池浏览器,不是通用商品交易骨架**(Product/Order 直购一期全隐藏,见 `docs/TODO.md:3`);`(tabs)/watermark.tsx` 全是死按钮(TODO.md:19 已规划改版,天然工地);仓库唯一"提交→审核态→记录列表"范式是 `showcase/`(submit.tsx + store/showcase.ts + records.tsx),做卖家上架直接照抄。

| 位置 | 动作 |
|---|---|
| `(tabs)/watermark.tsx` | 加"流程市场"入口卡 → `router.push('/watermark/market')`;激活现有死按钮。**市场挂水印坊二级板块,不新增 tab、不塞进扭蛋 mall** |
| `app/watermark/editor.tsx`(新建) | A+B 档图层编辑器,画布不放 ScrollView |
| `app/watermark/market.tsx` + `flow/[id].tsx`(新建) | 市场首页 + 单流程详情(before/after 预览 + **"用我自己的图试跑"**) |
| `app/watermark/publish.tsx` + `my-flows.tsx`(新建) | 卖家上架(照抄 showcase 三段式 + ProductStatus)+ 我的流程/审核态/收益 |
| `(tabs)/profile.tsx` | 快捷入口菜单(`{label,icon,onPress}` 数组,:176 附近)加"画师台/我的水印流程" |
| `store/watermark-flow-entitlement.ts`(新建) | 仿 `store/membership.ts` 配额模式记 `flowId→remainingUses` + `consumeFlowUse`;购买改状态参照 `store/gacha.ts`。会员免费次数与买断流程是两个额度池分开记 |
| `packages/shared/*`(五件套) | §2.2/§5.1 的 schema;**求解器 `solve(recipe,meta)→Doc` + 重放纯函数放 shared,前后端共用** |
| `lib/api.ts`(全 mock) | 加 `getWatermarkFlows/getWatermarkFlow/publishWatermarkFlow/buyWatermarkFlow/applyFlow`(照 `getPools` 范式,**applyFlow 走 api 接缝为服务端重放留位**) |
| `services/api` / `services/worker`(空壳) | 流程交易/结算/审核 + `flow-audit`+`flow-render` 队列 + Python 盲水印;后台审核在 Admin(Next.js+AntD) |

---

## 七、更新后分期落地(接上一篇 MVP→四期)

依赖顺序:**shared schema 是地基;编辑器先于流程录制;流程录制先于交易;服务端重放先于防盗与结算。**

- **MVP(大,3~4 人月)**:① shared 五件套 + `solve()`/重放纯函数;② A 档编辑器全量(合并用编组代替,画布不放 ScrollView);③ B 档 S 判定项(文字/形状描边、投影、渐变、图案、硬边剪贴蒙版);④ 泛化 L0+L1 全量(Figma constraints + 短边 basis + clamp);⑤ L2 颜色自适应(纯 Canvas);⑥ 流程录制→compile 声明式配方;⑦ 交易骨架(market/flow/publish 填死按钮,权益走 mock store,上架照抄 showcase);⑧ **applyFlow 走 api 接缝**(为服务端重放留位);⑨ 详情页"用自己图试跑"(限次)。
- **二期(中大)**:① **服务端重放 worker(@napi-rs/canvas),流程 JSON 永不下发(商业模式不归零的关键)**;② B 档双渲染(合并真栅格化 + 外发光/羽化落 worker);③ 私有 bucket + STS 签名 URL;④ 先审后发机审(flow-audit,审素材+审合成效果);⑤ L2 主体避让纯规则降级(手动框+中心安全区);⑥ 版本迁移地基(schemaVersion + upcaster + CI 回归夹具)。
- **三期(中)**:① Python worker 盲水印溯源(blind_watermark **MIT 可直接商用**,核查 #5 撤销"license 需替换";定位取证固证);② 服务端确定性重放(内容感知结果固化进 Doc);③ 结算链路(微信支付分账二级商户 + T+N + 月结);④ 会员权益接入;⑤ iOS IAP 通道。
- **四期**:① L2 自动主体检测(服务端 U2Net/RMBG);② 人审队列 + 品牌 logo 库比对(Admin);③ 上架多比例自动体检强制门禁(1:1/9:16/16:9/4:1 不通过不让上架);④ 短视频预览;⑤ IP/联名流程 + 版税池分成。

**关键依赖警告**:"流程 JSON 不下发"(二期-1)阻塞所有防盗与商业闭环——**MVP 若图省事本地重放并下发 JSON,二期必须重构且付费墙先天崩塌**,故 MVP 就要把 applyFlow 走 api 接缝。

---

## 八、关键论断核查结果(8 条,2 证伪 / 6 有限定)

| # | 论断 | 结论 | 要点 |
|---|---|---|---|
| 1 | "卖水印流程"有真实付费需求 | **证伪(部分)** | 西方有先例(Etsy/Creative Market 水印 Action、摄影师预设包),但**国内 C 端"加水印"付费意愿低**(付费点在"去水印");需重定位为"风格/IP 流程 + 溯源" + 国内付费验证 |
| 2 | 声明式配方 + Figma 锚点 + 短边基准能泛化到任意图达可接受保真度 | 有限定 | 平铺/角标/居中/横幅/反色可覆盖;极端长条比(4:1)靠 clamp 兜底;需上架多比例体检 |
| 3 | "流程 JSON 永不下发"消解 90% 防盗 | **证伪(过强)** | 编辑态/购买前试跑处漏水;防转卖文件但防不住功能克隆(中国著作权无解);删"90%"话术,定位"抬高成本+法律取证" |
| 4 | A+B 档 PS 功能三端所见即所得 + 与导出像素级对齐 | **证伪(强承诺)** | 三端三套渲染后端,只能感知级一致(SSIM/ΔE);外发光两端残;ScrollView bug 确认 open |
| 5 | 盲水印对 resize/裁剪不鲁棒 + license 不清需替换 | 有限定 | 鲁棒性画像**确认**(轻微裁剪即失效);但 license **是明确 MIT、可直接商用,撤销"需替换"** |
| 6 | 大陆 IAP 25%/12% + App 内必须走 IAP + H5 走微信不抽成 | 有限定(核心属实) | 全部确认且更严(小程序虚拟支付也被收编);H5 豁免是"浏览器内独立购买"的条件豁免,App 内不能有任何引导 |
| 7 | 端侧 ML 必须放服务端(CDN 不可靠 + 首屏负担) | 有限定 | 结论对但理由错:自托管一行解决 CDN、WASM 压缩后 ~2.5MB 可懒加载;H5 端可选做端侧避让预览,原生端不引 ML,出图统一服务端 |
| 8 | shared 已预置可复用地基,新增 WatermarkFlow 只需最小扩展 | 有限定 | 6 项地基属实;`FileVariantKind` 是 7 值非"四分级";Flow/Doc 是净新增五件套,非"扩展" |

---

## 九、风险清单(按优先级)

1. **定位风险(致命)**:当"水印生意"推 → 国内 C 端不付费,冷启动失败。→ 重定位创作者风格/IP 流程 + 阻断性付费验证。
2. **泛化保真度**:卖家 4:3 精排效果套买家 9:16 溢出/失衡 → 退款+差评(preset 行业头号差评)。→ 上架多比例强制体检 + 详情页"用自己图试跑" + 买家可微调。
3. **合规双红线**:UGC 侵权(卖家传别人 logo/明星脸)平台连带责任 + iOS 数字商品必须 IAP。→ 先审后发机审(审合成效果)+ storefront 条件编译。
4. **护城河高估**:防转卖文件但防不住功能克隆 + 试跑处漏水。→ 商业壁垒押社区网络效应 + 分成锁定 + 持续更新,技术护城河如实措辞。
5. **溯源脆弱**:盲水印 resize/裁剪即失效。→ 定位取证固证(需原始尺寸元数据),不写"任意副本可反查"。
6. **渲染一致性**:PS 效果三端不逐像素一致。→ SLA 定"感知级一致"、盲水印展示图与成品图同源、SSIM/ΔE 回归基线。
