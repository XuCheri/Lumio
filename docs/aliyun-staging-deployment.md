# Lumio Aliyun Staging Deployment Plan

Last updated: 2026-06-10

This plan is for the first Lumio staging environment on Alibaba Cloud. It assumes the future backend will include API services, PostgreSQL, Redis locks/cache, OSS asset delivery, payment callbacks, creator/admin tools, and async media jobs.

## 快速购买结论

现在建议买“应用 ECS + 托管 RDS + OSS”的组合，不建议把后端、数据库、文件存储都长期塞进一台服务器。

最推荐：

- ECS：2 核 4G，优先 `ecs.u1-c1m2.large`，买不到或价格差异明显时选同规格 2C4G 通用型/经济型。
- 系统盘：ESSD Entry 或 ESSD PL1，40-80 GB。
- 地域：华东 2 上海优先，备选华东 1 杭州；所有资源放同地域、同 VPC。
- 带宽：3-5 Mbps 先够用，图片和 PSD/Live2D 下载走 OSS/CDN，不走 ECS。
- 数据库：RDS PostgreSQL Basic Series，优先 2C4G，20-50 GB ESSD PL1。
- Redis：早期可先 Docker 跑，开始测扭蛋库存锁、支付回调和订单幂等后换小规格 Tair/Redis。
- OSS：标准存储、私有 Bucket、服务端签名上传/下载；移动端绝不能持有 AccessKey。
- 部署：先 Docker Compose + ACR/GitHub Actions/云效，不急着上 Kubernetes。

如果当前只跑前端预览和自动部署入口，2 核 2G ECS 可以作为过渡规格：

- 适合：Nginx/Caddy 静态站点、Expo Web/管理后台预览、HTTPS 反代、从 CI 拉取构建产物并发布。
- 不适合：在 ECS 本机长期跑 Node/Expo/Next 的完整构建、Android/iOS 打包、PostgreSQL、Redis、后端服务和媒体处理任务。
- 流水线做法：让 GitHub Actions、云效或 EAS 负责构建，ECS 只负责接收产物、拉镜像和重启服务。
- 购买配置：2C2G、40GB ESSD、3Mbps 带宽即可；如果偶尔要在服务器上执行 `npm install` 或 `expo export`，建议加 2GB swap，但这只能救急。

## Recommendation

Use a small ECS as the application host, but keep database and object storage as managed cloud services.

Recommended starting stack:

- Region: China East 2 Shanghai, or China East 1 Hangzhou if Shanghai availability/pricing is worse. Keep ECS, RDS, Redis/Tair and OSS in the same region and VPC.
- ECS: `ecs.u1-c1m2.large` or equivalent 2 vCPU / 4 GiB universal instance.
- Disk: ESSD Entry or ESSD PL1, 40-80 GB system disk.
- OS: Alibaba Cloud Linux 3 or Ubuntu 22.04 LTS.
- Public bandwidth: 3-5 Mbps fixed bandwidth for API and admin traffic. Do not serve purchased PSD/Live2D packages through ECS.
- Database: ApsaraDB RDS for PostgreSQL Basic Series, 2 vCPU / 4 GiB if budget allows. Start with 20-50 GB ESSD PL1.
- Redis: start with a small Tair/Redis instance when gacha draw/order locking begins. For very early API smoke tests, Redis in Docker on ECS is acceptable but should be replaced before payment/gacha testing.
- Storage: OSS Standard bucket, private access, server-side encryption, lifecycle rules.
- Image registry: Alibaba Cloud Container Registry or GitHub Container Registry. Prefer ACR if the ECS pulls from Alibaba Cloud VPC/region.
- CDN: optional for the first staging environment; enable after image/download traffic starts.

If budget is very tight, use one 2 vCPU / 4 GiB ECS with Docker Compose for API, PostgreSQL and Redis, plus OSS. This is acceptable only for the first prototype. Once payment callbacks, draw inventory, entitlement delivery, or creator uploads are being tested, move PostgreSQL to RDS.

## Why This Shape

Lumio is not only a content browsing app. It needs durable correctness around paid digital assets:

- PostgreSQL stores orders, payments, entitlements, immutable ledger entries, gacha pool versions, draw records, inventory and copyright cases.
- Redis/Tair is needed for idempotency keys, draw locks, rate limiting, hot feed cache and temporary upload state.
- OSS stores preview images, watermarked previews, original files, PSD packages, Live2D packages and copyright evidence.
- ECS should run the application runtime, reverse proxy, workers and deployment agent. It should not become the permanent database and file server.

## Purchase Checklist

### ECS

Select:

- Billing: pay-as-you-go while requirements are fluid; monthly subscription once the staging environment is always on.
- Instance: first choice `ecs.u1-c1m2.large` 2C4G. Lower-cost fallback `ecs.e-c1m2.large` 2C4G if available and cheaper.
- Avoid burstable `t` instances for persistent staging services.
- Network: VPC, one staging vSwitch, public IP enabled.
- Security group:
  - Allow `80` and `443` from `0.0.0.0/0`.
  - Allow `22` only from your own fixed IP or through a bastion/VPN.
  - Do not expose PostgreSQL or Redis publicly.

### RDS PostgreSQL

Select:

- Engine: PostgreSQL 16 or 17.
- Series: Basic Series for staging. High Availability Series for production-like staging later.
- Spec: 2C4G if budget allows; otherwise the smallest supported spec for early API tests.
- Storage: ESSD PL1, 20-50 GB.
- Network: same VPC as ECS.
- Backup: daily automatic backup, keep at least 7 days for staging.
- Access: whitelist only ECS private IP / VPC CIDR.

### OSS

Create at least these buckets or prefixes:

- `lumio-staging-public-preview`: public or CDN-backed previews only, no paid originals.
- `lumio-staging-private-assets`: private original files, PSD, Live2D, license files.
- `lumio-staging-review-evidence`: private copyright reports, upload evidence and review files.

Rules:

- Mobile app never receives OSS AccessKey.
- Backend creates upload credentials using STS or signed URLs.
- Backend creates short-lived signed download URLs only after entitlement checks.
- Turn on object versioning for paid/private assets if cost is acceptable.
- Add lifecycle rules for temporary uploads and failed processing objects.

### Optional Later

- CDN for previews and high-traffic download acceleration.
- WAF if public launch, payment callbacks and admin console are exposed.
- SLB if moving from single ECS to multiple API nodes.
- ACK/Kubernetes only after services grow beyond what Docker Compose can manage.
- OpenSearch/Meilisearch once catalog search and tags become real bottlenecks.

## Staging Topology

```mermaid
flowchart LR
  App["iOS / Android / Web Preview"] --> DNS["staging-api.lumio..."]
  DNS --> Nginx["Nginx or Caddy on ECS"]
  Nginx --> API["Lumio API container"]
  API --> PG["RDS PostgreSQL"]
  API --> Redis["Tair / Redis"]
  API --> OSS["OSS private buckets"]
  API --> ACR["Container Registry"]
  Worker["Media / notification worker"] --> PG
  Worker --> Redis
  Worker --> OSS
```

## CI/CD Target

Start with Docker Compose on ECS. It is mature enough for staging and avoids Kubernetes overhead.

Pipeline flow:

1. Developer pushes to `main` or `staging`.
2. CI runs lint, type checks and tests.
3. CI builds backend Docker image.
4. CI pushes image to Container Registry.
5. CI connects to ECS through SSH.
6. ECS pulls the new image.
7. ECS runs database migrations.
8. ECS restarts containers with `docker compose up -d`.
9. CI calls `/healthz`.
10. If health check fails, CI rolls back to the previous image tag.

Recommended image tags:

- `staging-latest`
- Git SHA, for example `staging-<short-sha>`

Recommended server paths:

- `/opt/lumio/docker-compose.staging.yml`
- `/opt/lumio/.env.staging`
- `/opt/lumio/releases/`
- `/opt/lumio/backups/`

## CI/CD Secrets

Store these in GitHub Actions, GitLab CI or Yunxiao variables, not in the repository:

- `STAGING_HOST`
- `STAGING_SSH_USER`
- `STAGING_SSH_PRIVATE_KEY`
- `ACR_REGISTRY`
- `ACR_USERNAME`
- `ACR_PASSWORD`
- `DATABASE_URL`
- `REDIS_URL`
- `OSS_ACCESS_KEY_ID`
- `OSS_ACCESS_KEY_SECRET`
- `OSS_BUCKET_PRIVATE_ASSETS`
- `OSS_BUCKET_PUBLIC_PREVIEW`
- `JWT_SECRET`
- payment sandbox secrets

Use a RAM user with least privilege. For OSS, create separate policies for upload, preview processing and private download signing when the backend is ready.

## Server Bootstrap

After buying ECS:

1. Create a non-root deploy user.
2. Install Docker and Docker Compose plugin.
3. Configure firewall and security group.
4. Create `/opt/lumio`.
5. Put `docker-compose.staging.yml` and `.env.staging` there.
6. Configure Nginx/Caddy with HTTPS.
7. Login to ACR from the server.
8. Run the first manual deployment.
9. Enable system log rotation and Docker log limits.
10. Add monitoring alerts for CPU, memory, disk, API health and SSL expiry.

## First Docker Compose Shape

The first compose file should contain:

- `api`: backend REST service.
- `worker`: async media/order/notification worker, can use the same image with a different command.
- `redis`: only if Tair is not yet purchased.
- `nginx` or `caddy`: reverse proxy and HTTPS.

Do not put PostgreSQL in the long-term staging compose file once payment/gacha tests start.

## Domain Plan

Suggested staging domains:

- `staging-api.lumio.example`
- `staging-admin.lumio.example`
- `staging-creator.lumio.example`
- `staging-assets.lumio.example` for CDN/OSS CNAME later

## Cost Control Notes

- Buy OSS storage packages only after actual traffic/storage pattern is visible.
- Use lifecycle rules to delete temporary uploads.
- Keep public ECS bandwidth small because previews/downloads should move to OSS/CDN.
- Pay-as-you-go is better until the staging stack stabilizes.
- Avoid production-grade HA infrastructure before the backend modules and traffic pattern are known.

## Upgrade Path

Phase 1:

- ECS 2C4G
- RDS PostgreSQL Basic
- OSS Standard
- Redis in Docker or small Tair
- Docker Compose deployment

Phase 2:

- Move Redis to Tair
- Add CDN for previews/downloads
- Add separate admin/creator frontend deploys
- Add migration rollback discipline and smoke tests

Phase 3:

- ECS 4C8G or two ECS behind SLB
- RDS High Availability
- Tair production-like instance
- WAF and full observability
- ACK only if container count and release complexity justify it

## References

- Alibaba Cloud ECS instance family documentation: https://www.alibabacloud.com/help/en/ecs/user-guide/overview-of-instance-families
- Alibaba Cloud OSS billing overview: https://www.alibabacloud.com/help/en/oss/billing-overview
- Alibaba Cloud OSS product overview: https://www.alibabacloud.com/product/oss
- Alibaba Cloud ApsaraDB RDS for PostgreSQL: https://www.alibabacloud.com/product/apsaradb-for-rds-postgresql
- Alibaba Cloud Container Registry: https://www.alibabacloud.com/product/container-registry
- Alibaba Cloud price calculator: https://www.alibabacloud.com/pricing-calculator
