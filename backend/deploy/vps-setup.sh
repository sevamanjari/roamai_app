#!/usr/bin/env bash
set -euo pipefail

# Idempotent Ubuntu/Debian VPS bootstrap for /opt/roamai/backend
APP_DIR="/opt/roamai/backend"

if ! id -u roamai >/dev/null 2>&1; then
  useradd --system --create-home --shell /bin/bash roamai
fi

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

mkdir -p "$APP_DIR"
chown -R roamai:roamai /opt/roamai

cd "$APP_DIR"
npm ci
npm run build
npm prune --omit=dev

cp "$APP_DIR/deploy/roamai-backend.service" /etc/systemd/system/roamai-backend.service
systemctl daemon-reload
systemctl enable roamai-backend
systemctl restart roamai-backend
systemctl status roamai-backend --no-pager

