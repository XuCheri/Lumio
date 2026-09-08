# 管理后台部署

更新：2026-09-09。后台与 API 共用生产 Compose 和同一条发布流水线。当前工作包的实测结果见[后台部署验证](verification/2026-09-08-admin-deployment.md)；网站备案与公网 HTTPS 仍需完成，不能把内部部署视为正式双端上线。

## 发布链路

`main`／`staging` 命中后台、API 或部署相关路径后，先执行同一提交的完整 CI，再同步代码到 `/opt/lumio`。Compose 按顺序构建 API 和 Next.js standalone 镜像，等待数据库、API、后台健康。后台以非 root 用户运行，只绑定服务器 `127.0.0.1:3002`。

`API_ORIGIN=http://api:3001` 在构建时固化；浏览器的 `/api/*` 由 Next 代理到 API 服务，不需要暴露内部容器地址。`LUMIO_ADMIN_REVISION` 注入该镜像对应的完整 Git SHA，`/health` 禁止缓存。发布后脚本核对 SHA、登录 HTML、所有关联 JS／CSS、数据库健康代理和匿名管理接口 401，任一失败使部署 job 失败。

## 备案及证书就绪前的访问

使用已有部署 SSH 身份建立本地隧道，然后在 Chrome 访问 `http://localhost:3002`。命令在使用期间保持运行，用完 Ctrl+C 结束；不要把端口绑定到 `0.0.0.0`。

```bash
ssh -N -o ExitOnForwardFailure=yes \
  -L 127.0.0.1:3002:127.0.0.1:3002 \
  -i /path/to/deploy_key deploy@your-server
```

API 的 `ADMIN_ORIGINS` 必须明确包含 `http://localhost:3002`。这是仅经 SSH 转发的本机入口；生产 Cookie 保持 Secure、HttpOnly、SameSite=Strict，不为公网 HTTP 放宽保护。浏览器对 localhost 的实际行为由生产镜像 Chromium 用例验证。使用公网域名时必须启用 HTTPS，并改为对应的精确 Origin。

首次账号通过运维入口建立，没有默认密码或公开注册。先构建 API，再将含 `username`、`password`、可选 `displayName` 的 JSON 从受保护文件或密码管理器经标准输入送入：

```bash
docker compose --env-file .env -f infra/docker/docker-compose.prod.yml \
  exec -T api node dist/scripts/bootstrap-admin.js --stdin
```

避免直接把密码作为命令参数。已有任何后台账号时初始化会失败，不覆盖旧账号；成功只输出账号名称。输入最多 4096 字节，密码仍遵循至少 12 字符、最多 72 个 UTF-8 字节。真实凭证只交付至私有记录，不放入 Git、截图、CI 或日志。

## 公网 HTTPS 入口

备案及域名／证书就绪后，以 [Nginx 示例](../deploy/nginx/lumio-admin.conf.example)配置独立后台域名，再将其 HTTPS Origin 加入服务器 `.env` 的 `ADMIN_ORIGINS` 并重建 API 容器。先验证登录、刷新、写入、退出和匿名保护，再开放给运营人员。公网不开放 3001／3002，且不允许通配 Origin。

手动发布时必须指定真实提交，并保留原有 env：

```bash
cd /opt/lumio
# 将下面值替换为已通过 CI 的 40 位 SHA
export LUMIO_DEPLOY_REVISION=FULL_VERIFIED_GIT_SHA
docker compose --parallel 1 --env-file .env -f infra/docker/docker-compose.prod.yml \
  up -d --build --wait --wait-timeout 120
docker compose --env-file .env -f infra/docker/docker-compose.prod.yml \
  exec -T admin node /app/verify-admin-deployment.mjs "$LUMIO_DEPLOY_REVISION"
```

回退须重新发布已验证提交对应的后台及 API，并核对数据库迁移兼容性；不删除数据卷。不要仅改版本环境变量冒充旧版回退。

## 自动化

`pnpm test:deploy` 验证 Docker 实际上下文隔离及部署检查失败条件。`pnpm test:admin-deployment` 使用指定的本地 API／Admin 镜像建立独立 Compose 项目和测试库，执行首个账号初始化、防重复、非 root、版本与资源验收，再通过真实浏览器验证生产 Cookie、登录、商家写入刷新和退出。结束只清理该测试项目及数据卷。

```bash
LUMIO_API_TEST_IMAGE=lumio-api:ci \
LUMIO_ADMIN_TEST_IMAGE=lumio-admin:ci \
LUMIO_ADMIN_EXPECTED_REVISION=FULL_VERIFIED_GIT_SHA \
pnpm test:admin-deployment
```

此测试保留生产 Cookie 与 Origin 规则，不复用开发 API；报告在 `playwright-report/admin-deployment/` 和 `test-results/`。更多业务、权限及并发用例继续由既有 PostgreSQL、后台和 H5 测试负责。

实现参考：[Next.js 14 standalone 与 monorepo 输出](https://nextjs.org/docs/14/app/api-reference/next-config-js/output)、[Dockerfile 独立 ignore 规则](https://docs.docker.com/build/concepts/context/#dockerignore-files)。

## 母版上传

T05b 的存储配置、私有桶要求及开通后验收见[图片母版私有存储](artwork-storage.md)。Nginx 示例允许 24 MiB 请求和 150 秒上游等待，应用上传内容仍限 20 MiB。正式入口必须实际应用这些配置并验证较大图片；修改仓库示例不会自动替换服务器的 root 所有配置。
