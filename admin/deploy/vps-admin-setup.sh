#!/usr/bin/env bash
set -euo pipefail

# Idempotent Ubuntu/Debian VPS bootstrap for /opt/roamai/admin
APP_DIR="/opt/roamai/admin"

if ! id -u roamai >/dev/null 2>&1; then
  useradd --system --create-home --shell /bin/bash roamai
fi

if [ ! -f "$APP_DIR/.env" ]; then
  echo "NEXT_PUBLIC_ADMIN_API_BASE_URL=https://admin-roamai.sevamanjarilabs.in" > "$APP_DIR/.env"
fi

cd "$APP_DIR"
npm ci
npm run build

chown -R roamai:roamai /opt/roamai

cp "$APP_DIR/deploy/roamai-admin.service" /etc/systemd/system/roamai-admin.service
systemctl daemon-reload
systemctl enable roamai-admin
systemctl restart roamai-admin
systemctl status roamai-admin --no-pager
