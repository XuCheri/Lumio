#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/lumio-mobile}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
NGINX_CONF="/etc/nginx/conf.d/lumio-mobile.conf"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Please run as root, for example: sudo bash bootstrap-ecs-frontend.sh"
  exit 1
fi

echo "Installing packages..."
if command -v dnf >/dev/null 2>&1; then
  dnf update -y
  dnf install -y nginx rsync
elif command -v yum >/dev/null 2>&1; then
  yum update -y
  yum install -y nginx rsync
elif command -v apt-get >/dev/null 2>&1; then
  apt-get update
  apt-get install -y nginx rsync
else
  echo "Unsupported Linux package manager. Install nginx and rsync manually."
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

    location / {
        try_files \$uri \$uri.html \$uri/ /index.html;
    }

    location ~* \.(?:js|css|png|jpg|jpeg|gif|webp|svg|ico|woff2?)$ {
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
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #f7fbff;
        color: #172033;
      }
      main {
        max-width: 560px;
        padding: 40px 24px;
        text-align: center;
      }
      h1 {
        margin: 0 0 12px;
        font-size: 32px;
      }
      p {
        margin: 0;
        line-height: 1.8;
        color: #607085;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Lumio staging is ready</h1>
      <p>GitHub Actions can now deploy the Expo Web build to this server.</p>
    </main>
  </body>
</html>
EOF
chown "$DEPLOY_USER:$DEPLOY_USER" "$APP_DIR/index.html"

echo "Starting nginx..."
systemctl enable --now nginx
nginx -t
systemctl reload nginx

echo "Done."
echo "Next: add your GitHub Actions public key to /home/$DEPLOY_USER/.ssh/authorized_keys"
