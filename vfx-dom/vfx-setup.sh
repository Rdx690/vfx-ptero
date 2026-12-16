#!/usr/bin/env bash
# VFX Studio - DOM Cloud setup (first deploy aur har update ke baad)
set -euo pipefail
cd "$(dirname "$0")"
node -e 'const[a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)' || { echo "Node 22.13+ chahiye (recipe me: node lts)"; exit 1; }
if [ ! -f .env ]; then
  cp .env.example .env
  [ -n "${DOMAIN:-}" ] && sed -i "s#^APP_URL=.*#APP_URL=\"https://${DOMAIN}\"#" .env
  chmod 600 .env
fi
mkdir -p storage/servers storage/backups storage/logs tmp
npm install --no-audit --no-fund
echo "Setup done."
