# @lumio/admin — 管理后台

Next.js 14(App Router)+ Ant Design 5。

职责:用户/画师/商品/订单管理、内容审核(含 AI 作品检测拒绝)、扭蛋池审核、支付账务、版权风控(封号/封设备/泄漏溯源反查)、运营配置。

复用 `@lumio/shared` 的领域类型与(未来 Swagger 生成的)API client。

## 本地开发

```bash
pnpm --filter @lumio/api dev      # 先起后端(:3001)
pnpm --filter @lumio/admin dev    # 起后台(:3002),/api 已代理到后端
```

- 看板:`http://localhost:3002`
- 登录:`http://localhost:3002/login`

## 当前进度(M0)

脚手架:布局壳(AdminShell 左侧菜单)+ 看板占位 + 登录占位 + api client + AntD 主题(brand 珊瑚粉)。
业务模块随后端里程碑接入:**奖池管理 / 内容审核**(M5 最优先),数据看板(M2 起有真实数据)。
