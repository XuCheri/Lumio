# @lumio/admin

Next.js 14 App Router + Ant Design 5 运营后台。

一期职责是管理商家、画师、各期奖池及作品、流程商品、首页广告、用户、钱包与交易，详见[需求基线](../../docs/prd-v1.md)。

## 当前状态

已接入独立后台账号、真实登录／退出、8 小时 HttpOnly Cookie 会话、owner／viewer 角色、真实数据看板及所有者账号列表。商家、画师资料可分别建档、编辑、归档和搜索；双方的合作面板支持多对多关联、解除及恢复，保留审计和版本冲突保护。普通 App JWT 无法进入管理接口；会话过期、账号停用和角色变更由后端实时检查。平台 owner 维护资料及合作关系、viewer 只读，未实现的业务菜单暂不可操作。商家自助入口与作品／奖池管理仍待建设。

后台接入顺序：平台登录与权限 → 商家／画师 → 作品／奖池 → 流程管理 → 钱包订单与首页运营，任务见[路线图](../../docs/roadmap.md)。商家工作入口不能直接复用平台管理员权限。

## 本地开发

```bash
pnpm --filter @lumio/api dev
pnpm --filter @lumio/admin dev
```

后台默认在本机 3002 端口运行，`next.config.mjs` 将 `/api` 转发到后端。页面入口为 `/login`、`/`、`/merchants`、`/artists` 和仅所有者可读的 `/accounts`。从资料行的“合作画师／合作商家”进入双向管理面板。没有默认账号或公开注册接口。

首次运行先对目标开发库执行迁移，再由具备运维权限的人使用 `pnpm --filter @lumio/api admin:bootstrap` 创建首个所有者。凭证通过当前进程环境 `ADMIN_BOOTSTRAP_USERNAME`、`ADMIN_BOOTSTRAP_PASSWORD`、可选 `ADMIN_BOOTSTRAP_NAME` 注入，不提交 Git、不写入命令历史。账号 3–64 位字母／数字／点／下划线／短横线；密码至少 12 个字符且最多 72 个 UTF-8 字节。已有任何后台账号时命令拒绝再次初始化，不会覆盖旧账号。

API 的 `ADMIN_ORIGINS` 必须包含后台实际 Origin（协议、域名、端口），开发默认允许本机 3002。公网生产必须显式配置 HTTPS 后台来源；备案期间可通过仅绑定本机的 SSH 隧道访问，详见[后台部署](../../docs/DEPLOY-ADMIN.md)。未配置时后台写请求拒绝。生产 Cookie 带 Secure，开发 HTTP 不带。`API_ORIGIN` 必须在 Next **构建时**设置，因为 rewrites 随构建固化；默认是 `http://localhost:3001`。

```bash
pnpm --filter @lumio/admin typecheck
pnpm --filter @lumio/admin build
```

根目录 `pnpm test:e2e` 运行 Playwright：先准备空白专用测试库并设置 `TEST_DATABASE_URL`，安装 Chromium（`pnpm exec playwright install chromium`）。测试启动隔离 API、构建并启动后台生产包，在 3411／3412 端口执行真实登录、错误密码、统计、刷新、角色拒绝和退出；拒绝复用已占用的服务，结束清理自身夹具与进程。JUnit／截图位于根 `test-results/`，HTML／失败 trace 见 `playwright-report/`。另有 `pnpm test:admin-deployment` 对实际 Docker 生产镜像、Secure Cookie、初始化与写入进行验证；流程见[后台部署](../../docs/DEPLOY-ADMIN.md)。当前没有单独 lint 脚本；原生 App 测试不在此范围，详见[测试方案](../../docs/testing.md)。
