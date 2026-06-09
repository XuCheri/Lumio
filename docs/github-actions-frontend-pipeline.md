# Lumio Frontend Staging Pipeline

Last updated: 2026-06-10

This pipeline deploys the current Expo Web frontend to the Alibaba Cloud ECS staging server. GitHub Actions performs the build; ECS only hosts the generated static files through Nginx.

## Current Strategy

- Build target: `apps/mobile`
- Build command: `npm run build:web`
- Output directory: `apps/mobile/dist`
- Server runtime: Nginx static hosting
- Deploy method: GitHub Actions + SSH + rsync
- Default server path: `/var/www/lumio-mobile`

This is intentionally frontend-only. Backend APIs, admin console, Docker images and database migrations should be added after the frontend contract becomes clearer.

## Repository Files

- `.github/workflows/deploy-mobile-web.yml`: CI/CD workflow.
- `deploy/nginx/lumio-mobile.conf.example`: Nginx site config example.
- `apps/mobile/package.json`: adds `typecheck` and `build:web` scripts.
- `apps/mobile/.nvmrc`: pins the Node.js version used locally and in CI.

## ECS Bootstrap

Run these commands after logging in to the ECS server.

For Alibaba Cloud Linux 3:

```bash
sudo dnf update -y
sudo dnf install -y nginx rsync
sudo systemctl enable --now nginx
sudo mkdir -p /var/www/lumio-mobile
```

You can also use the repository bootstrap script:

```bash
sudo bash deploy/scripts/bootstrap-ecs-frontend.sh
```

Create a deploy user:

```bash
sudo useradd -m -s /bin/bash deploy
sudo mkdir -p /home/deploy/.ssh
sudo chmod 700 /home/deploy/.ssh
sudo touch /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
sudo chown -R deploy:deploy /home/deploy/.ssh
sudo chown -R deploy:deploy /var/www/lumio-mobile
```

Generate an SSH key on your own computer, then put the public key into `/home/deploy/.ssh/authorized_keys`:

```bash
ssh-keygen -t ed25519 -C "github-actions-lumio-staging"
```

Install the Nginx config:

```bash
sudo cp /path/to/lumio-mobile.conf /etc/nginx/conf.d/lumio-mobile.conf
sudo nginx -t
sudo systemctl reload nginx
```

For Expo static exports, make sure the route fallback contains `$uri.html`:

```nginx
try_files $uri $uri.html $uri/ /index.html;
```

If you do not have a domain yet, access the server by public IP. Once a domain is ready, set `server_name` to the domain and configure HTTPS.

## GitHub Secrets

Add these in GitHub repository settings:

- `STAGING_HOST`: ECS public IP or domain.
- `STAGING_USER`: `deploy`.
- `STAGING_SSH_PRIVATE_KEY`: private key matching the public key in `authorized_keys`.

Optional:

- `STAGING_PORT`: SSH port, default `22`.
- `STAGING_DEPLOY_PATH`: default `/var/www/lumio-mobile`.
- `STAGING_WEB_URL`: `http://your-ip-or-domain`, used for the final health check.

## GitHub Workflow Behavior

The workflow runs on:

- push to `main`
- push to `staging`
- manual `workflow_dispatch`

It performs:

1. checkout
2. setup Node.js 24.15.0
3. `npm ci`
4. `npm run lint`
5. `npm run typecheck`
6. `npm run build:web`
7. upload `apps/mobile/dist` to ECS
8. optional HTTP verification

## Security Notes

- Do not put server passwords or private keys in the repository.
- Restrict ECS security group port `22` to your IP or keep the deploy SSH key limited to this server.
- Keep only ports `80` and `443` public for the web app.
- Do not store OSS AccessKey, payment secrets or database credentials in the frontend app.

## Next Phases

When backend work starts:

- Add API service Dockerfile.
- Add Docker image build and push to Container Registry.
- Add server-side `.env.staging`.
- Add database migration step.
- Add `/healthz` and smoke tests.
- Move backend deployment into a separate workflow or job.
