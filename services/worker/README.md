# @lumio/worker · 云端水印出图

独立 Node 进程通过内部 HTTP API 领取 PostgreSQL 持久任务，在每个任务专属的 Chromium 沙箱内执行 shared 渲染器，再回传 PNG。API 负责用户权限、素材／成品私有存储及任务事务，Worker 不接收数据库、S3 或 JWT 密钥。

当前入口是作者套用自己的已保存草稿。商品购买授权、扭蛋交付和原生保存仍待接入，完整说明见[出图文档](../../docs/watermark-render-jobs.md)。

API 和 Worker 配置同一独立的 `WATERMARK_WORKER_TOKEN`（32–256 字符，不提交 Git），API 配好私有存储并迁移。Worker 另设 `WATERMARK_API_ORIGIN`，例如 `http://127.0.0.1:3001`，只接受不带路径、用户名或密码的 HTTP(S) origin。

```sh
pnpm --filter @lumio/worker exec playwright install chromium
pnpm --filter @lumio/worker build
pnpm --filter @lumio/worker start
```

正式部署定义位于生产 Compose 的 `render` profile。先验证独立镜像，目标服务器也须运行同样测试；非 root、Chromium sandbox、seccomp、只读文件系统和资源限制不可取消。

```sh
docker build -f services/worker/Dockerfile -t lumio-watermark-worker:test .
pnpm test:worker-deployment
```

`SIGTERM`／`SIGINT` 关闭浏览器及轮询。未提交任务在租约到期后重新领取。日志仅记录任务 ID、事件和固定错误分类；浏览器不会拿到服务密钥，全部浏览器网络请求被拦截。
