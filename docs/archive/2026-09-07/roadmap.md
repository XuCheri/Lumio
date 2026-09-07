# 实施路线图

- **Phase 0 · 地基（进行中）**：monorepo + 设计系统(token/暗色) + 领域模型 + mock 数据层 + mobile H5 四 Tab 骨架 + docs + infra/CI 脚手架。
  - 退出：H5 跑出带 mock 的可点击骨架；`pnpm typecheck/lint/test` 全绿。
- **Phase 1 · 扭蛋 + 商城（H5 先行）**：多渠道登录壳、池详情/单多连动画/结果/全收集、商品详情、直购下单(mock 支付)、资产库。
- **Phase 2 · 扭蛋引擎（后端）**：池/概率版本/库存/抽取记录、保底、重复处理、合规公示、幂等防超卖、仿真测试。
- **Phase 3 · 社交 + 绑定**：动态社区、情侣/闺蜜绑定与专属池。
- **Phase 4 · 水印 + 防盗**：水印坊、隐形盲水印嵌入/提取/反查、版权风控（封号/封设备/申诉）。
- **Phase 5 · 画师台 + 后台**：创作者入驻/上架/收益；Admin（Next.js+AntD）。
- **Phase 6 · 支付与交付**：微信/支付宝/币种/IAP、钱包账本、签名下载、CDN 变体、退款。
- **Phase 7 · 上线**：可观测、协议与盲盒公示、EAS 出双端 RC。

## 验证
- H5：`pnpm --filter @lumio/mobile web`，浏览器逐屏核对。
- 质量门禁：`pnpm typecheck && pnpm lint && pnpm test`。
- 后端：`pnpm infra:up` 起依赖，`pnpm --filter @lumio/api test`（含扭蛋仿真 + 账本不变量 + 盲水印往返）。
- E2E：Playwright（抽卡 / 下单→资产库 / 发动态 / 绑定）。
