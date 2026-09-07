# 首版数据库恢复资料

- `schema-v1.prisma` 原样来自提交 `79e8c34da4d6c5c5ce01b2d73568b2bfebfa9774`。它早于第一份正式 migration，不能直接把它当作 `20260818000000_init` 已执行。
- `v1-to-init.sql` 仅供恢复工作流使用，不属于正常 `prisma migrate deploy` 的迁移目录。恢复工具必须先精确比对旧模型、确认空迁移历史，再备份、恢复临时副本并演练。
- 转换在事务内完成，不删除业务行；之后登记初始化基线并运行全部后续迁移。不能修改已经发布的 migration.sql 来代替此过程。

旧账本 `topup` 对应充值，`draw/box` 对应扭蛋扣款，`member` 对应直接购买扣款，`refund` 对应退款；金额、标题、时间和记录 ID 保留。原始旧分类仍保存在迁移前备份中。关系 `pending/bonded` 转为 `invited/active`，订单 `created/canceled` 转为 `pending/cancelled`，其他已有状态保留。

已有微信等第三方身份及 `User.passwordHash` 保留。若存在旧 `AuthIdentity.provider=password` 行，转换会拒绝并完整回滚，须先核实其语义，不能擅自映射成短信身份或删除。

回归入口：`pnpm test:integration` 中的 `legacy-v1.integration.test.ts`。另保留 `legacy-baseline.integration.test.ts` 验证真正由初始化 SQL 创建的旧库，两种历史边界分别测试。
