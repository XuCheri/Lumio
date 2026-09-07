# @lumio/shared

前后端共享的领域类型、Zod 契约、纯函数及模拟数据。

| 文件 | 责任 |
| --- | --- |
| `src/schema.ts`、`types.ts` | 领域数据结构及类型 |
| `src/auth-contract.ts` | 账号请求／响应与校验规则 |
| `src/stage3-contract.ts` | 目录、抽取、钱包／账本和资产契约；文件名为历史命名 |
| `src/account-contract.ts` | 会员、绑定、抽取历史 |
| `src/commerce-contract.ts` | 当前充值／会员 SKU 及订单；尚无正式流程购买 SKU |
| `src/gacha-engine.ts` | 前端模拟抽取参考逻辑；真实交易由 API gacha service 执行 |
| `src/watermark-engine.ts` | 图层求解、输入槽位和流程编译，纯函数 |
| `src/membership.ts`、`mock.ts` | 占位套餐及模拟数据，不能视为最终运营配置 |
| `openapi/lumio-api.json` | NestJS 生成的 HTTP 契约快照 |

浏览器／React Native 入口解析源码；Node 运行时使用构建后的 CommonJS 产物。因此 API 构建前需要 shared build，现有 API scripts 已包含该步骤。

```bash
pnpm --filter @lumio/shared build
pnpm --filter @lumio/shared typecheck
pnpm --filter @lumio/shared test
```

测试使用 Vitest。API 契约变更后在仓库根运行 `pnpm openapi`，说明见[OpenAPI README](openapi/README.md)。当前没有自动生成的前端 client。

流程、商品和商家／画师模型的后续演进见[架构方案](../../docs/architecture.md)；同步更新实际消费者与测试，不能只修改共享类型。
