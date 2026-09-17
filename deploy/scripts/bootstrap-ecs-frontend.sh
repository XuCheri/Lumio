#!/usr/bin/env bash
# 在阿里云 ECS（或任意 Linux）上一次性初始化 Lumio H5 静态托管环境。
# 安装 nginx + rsync，创建 deploy 用户与目录，写入 SPA nginx 配置。
# 用法：sudo bash bootstrap-ecs-frontend.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/lumio-mobile}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
NGINX_CONF="/etc/nginx/conf.d/lumio-mobile.conf"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "请用 root 运行，例如：sudo bash bootstrap-ecs-frontend.sh"
  exit 1
fi

echo "Installing packages..."
if command -v dnf >/dev/null 2>&1; then
  dnf install -y nginx rsync
elif command -v yum >/dev/null 2>&1; then
  yum install -y nginx rsync
elif command -v apt-get >/dev/null 2>&1; then
  apt-get update
  apt-get install -y nginx rsync
else
  echo "未识别的包管理器，请手动安装 nginx 与 rsync。"
  exit 1
fi

echo "Creating deploy user and app directory..."
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "$DEPLOY_USER"
fi

mkdir -p "$APP_DIR"
mkdir -p "/home/$DEPLOY_USER/.ssh"
touch "/home/$DEPLOY_USER/.ssh/authorized_keys"
chmod 700 "/home/$DEPLOY_USER/.ssh"
chmod 600 "/home/$DEPLOY_USER/.ssh/authorized_keys"
chown -R "$DEPLOY_USER:$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
chown -R "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR"

echo "Writing nginx config..."
cat > "$NGINX_CONF" <<EOF
server {
    listen 80;
    server_name _;

    root $APP_DIR;
    index index.html;

    access_log /var/log/nginx/lumio-mobile.access.log;
    error_log /var/log/nginx/lumio-mobile.error.log;

    # 后端 API 反代（H5 与 App 用 /api,同源经此转发到本机 :3001）
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 30s;
    }

    # Expo 静态导出：/profile -> profile.html，回退 index.html
    # Lumio dynamic route templates: keep SSR HTML consistent with the requested screen.
    location ~ ^/(artist|pool|shop|draw|event|topic|u|post)/[^/.]+/?\$ {
        try_files \$uri /\$1/[id].html =404;
    }
    location ~ ^/legal/[^/.]+/?\$ {
        try_files \$uri /legal/[doc].html =404;
    }

    location / {
        try_files \$uri \$uri.html \$uri/ /index.html;
    }

    # 指纹化静态资源长缓存（_expo/static 下文件名含 hash）
    location ~* \.(?:js|css|png|jpg|jpeg|gif|webp|avif|svg|ico|woff2?)$ {
        expires 30d;
        add_header Cache-Control "public, max-age=2592000, immutable";
        try_files \$uri =404;
    }
}
EOF

echo "Adding a temporary landing page..."
cat > "$APP_DIR/index.html" <<EOF
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Lumio Staging</title>
    <style>
      body { margin:0; min-height:100vh; display:grid; place-items:center;
        font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
        background:#faf7f4; color:#201b26; }
      main { max-width:560px; padding:40px 24px; text-align:center; }
      h1 { margin:0 0 12px; font-size:32px; }
      p { margin:0; line-height:1.8; color:#7c6b7c; }
    </style>
  </head>
  <body>
    <main>
      <h1>光与水 · Lumio staging is ready</h1>
      <p>GitHub Actions 现在可以把 Expo Web 构建产物部署到这台服务器了。</p>
    </main>
  </body>
</html>
EOF
chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/index.html"

echo "Starting nginx..."
nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "Done."
echo "下一步：把 GitHub Actions 用的部署公钥追加到 /home/$DEPLOY_USER/.ssh/authorized_keys"
