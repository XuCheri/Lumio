# @lumio/mobile

Expo 56 + React Native + RN Web 应用，使用 Expo Router、NativeWind、TanStack Query 和 Zustand。

当前有首页、扭蛋商城、社区、水印坊、个人中心五个 Tab，以及账号、奖池、抽取、资产和编辑器等页面。一期核心按[需求基线](../../docs/prd-v1.md)收敛为扭蛋和水印坊；现有入口不代表已确认全部首发。

## 启动

在仓库根安装依赖后：

```bash
pnpm --filter @lumio/mobile web
```

默认使用模拟模式。已启动 API 时：

```bash
EXPO_PUBLIC_API_BASE=http://localhost:3001/api pnpm --filter @lumio/mobile web
```

原生设备需使用可访问的开发机地址。生产 H5 构建通常使用同源 `/api`，由 Nginx 代理。

## 主要代码入口

| 路径 | 责任 |
| --- | --- |
| `src/app/` | Expo Router 页面；`(tabs)` 是当前五个主入口 |
| `src/lib/api.ts`、`http.ts` | 手写业务 API 与 token／HTTP；已接入模块有真实／模拟分支 |
| `src/hooks/use-account.ts`、`src/lib/account-query.ts` | 按账号隔离查询及交易后缓存更新 |
| `src/lib/draw-flow.ts`、`src/store/draw-session.ts` | 导航前抽取、内存结果会话；刷新结果页不重新发起抽取 |
| `src/store/session.ts` | 登录用户和资料状态 |
| `src/store/watermark-editor.ts` | 本地图层文档、编辑动作、撤销重做 |
| `src/app/watermark/`、`src/lib/watermark/` | H5 编辑、套用、Canvas 导出及本地流程保存 |
| `src/theme/tokens.ts`、`global.css` | 雾蓝风格、深浅色语义 token |

账号、目录、扭蛋、钱包、资产、会员和绑定已有真实接口。社区／第三方登录仍为模拟，收藏为本地状态；水印流程尚无服务端商品和购买授权。原生画笔与高清出图不能按 H5 完成度判断。

## 检查与构建

```bash
pnpm --filter @lumio/mobile typecheck
pnpm --filter @lumio/mobile lint
pnpm --filter @lumio/mobile build
```

构建产物为 `apps/mobile/dist`。目前没有 App 功能自动化测试脚本，建设要求见[测试方案](../../docs/testing.md)；此状态不能用 shared 单元测试替代。
