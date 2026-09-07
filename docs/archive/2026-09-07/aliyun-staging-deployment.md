# H5 Staging 部署（阿里云 ECS + Nginx）

把 `apps/mobile` 的 Expo Web 静态产物（`expo export -p web` → `apps/mobile/dist`）通过 GitHub Actions 构建并 rsync 到 ECS 上的 nginx。

## 一、流程总览
```
push main/staging ─▶ GitHub Actions (.github/workflows/deploy-web.yml)
  pnpm install → typecheck → test → 构建 dist → ssh/rsync 到 ECS:/var/www/lumio-mobile
                                                        ▲
                                          nginx 托管静态文件
```

## 二、服务器一次性初始化
在 ECS 上以 root 执行：
```bash
sudo bash deploy/scripts/bootstrap-ecs-frontend.sh
```
脚本会：安装 nginx + rsync；创建 `deploy` 用户与 `/var/www/lumio-mobile`；写入 SPA nginx 配置（`try_files $uri $uri.html /index.html`，适配 Expo 静态路由）；放一个占位首页并启动 nginx。

然后把 **CI 部署用的 SSH 公钥** 追加到：
```
/home/deploy/.ssh/authorized_keys
```
> 生成专用部署密钥：`ssh-keygen -t ed25519 -C lumio-deploy -f lumio_deploy`（私钥进 GitHub Secret，公钥进服务器）。

nginx 配置另有独立示例：`deploy/nginx/lumio-mobile.conf.example`（含 gzip / HTTPS 提示）。

## 三、GitHub 仓库 Secrets
| Secret | 必填 | 说明 |
| --- | --- | --- |
| `STAGING_HOST` | 是 | ECS 公网 IP 或域名 |
| `STAGING_USER` | 是 | 部署用户，通常 `deploy` |
| `STAGING_SSH_PRIVATE_KEY` | 是 | 上面生成的私钥全文 |
| `STAGING_PORT` | 否 | SSH 端口，默认 `22` |
| `STAGING_DEPLOY_PATH` | 否 | 默认 `/var/www/lumio-mobile` |
| `STAGING_WEB_URL` | 否 | 填了则部署后 curl 健康检查（如 `http://<ip>/`） |

## 四、触发方式
- 自动：push 到 `main` / `staging` 且改动 `apps/mobile/**`、`packages/shared/**` 或该 workflow。
- 手动：Actions 页面 `workflow_dispatch`。

## 五、本地预演构建
```bash
pnpm --filter @lumio/mobile build   # 产物在 apps/mobile/dist
npx serve apps/mobile/dist          # 或任意静态服务器本地校验
```

## 六、上线后建议
- 配 HTTPS（阿里云证书 / certbot），80 → 443 跳转。
- 国内可叠加阿里云 CDN 回源到该 nginx，加速 JS/图片。
- 后续接后端时，新增 `services/api` 的部署 workflow（Docker → ECS/ACK），与本前端流水线分离。
