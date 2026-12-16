#!/usr/bin/env bash
# VFX PANEL — connect a domain with Nginx + free Let's Encrypt SSL
#   sudo bash scripts/vfx-domain.sh panel.example.com you@example.com
set -Eeuo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ok()  { printf '\033[32m✔ %s\033[0m\n' "$*"; }
die() { printf '\033[31m✘ %s\033[0m\n' "$*" >&2; exit 1; }
printf '\n\033[38;5;171m◆ VFX PANEL — Domain + SSL setup\033[0m  \033[38;5;141mby SOURAJITVFX • VFX STUDIO\033[0m\n\n'
[[ ${EUID} -eq 0 ]] || die "Run as root: sudo bash scripts/vfx-domain.sh <domain> <email>"
DOMAIN="${1:-}"; EMAIL="${2:-}"
[[ -n "$DOMAIN" ]] || read -r -p "Domain (e.g. panel.example.com): " DOMAIN
[[ -n "$EMAIL" ]]  || read -r -p "Email for SSL notices: " EMAIL
[[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || die "Invalid domain."
PORT="$(grep -E '^PORT=' "$APP_DIR/.env" 2>/dev/null | head -1 | cut -d= -f2 | tr -d '"' || true)"; PORT="${PORT:-3000}"

echo "Make sure the DNS A record of ${DOMAIN} points to this server's public IP (Cloudflare proxy: set to DNS only until SSL is issued)."
read -r -p "DNS is ready? [y/N] " a; [[ "$a" =~ ^[Yy] ]] || die "Cancelled."

export DEBIAN_FRONTEND=noninteractive
apt-get update -y >/dev/null && apt-get install -y nginx certbot python3-certbot-nginx >/dev/null
cat > "/etc/nginx/sites-available/vfx-panel" <<NGINX
server {
    listen 80;
    server_name ${DOMAIN};
    client_max_body_size 512m;
    location / {
        proxy_pass http://127.0.0.1:${PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/vfx-panel /etc/nginx/sites-enabled/vfx-panel
rm -f /etc/nginx/sites-enabled/default
nginx -t && (systemctl reload nginx 2>/dev/null || nginx -s reload || nginx)
ok "Nginx proxy ready for ${DOMAIN} -> 127.0.0.1:${PORT}"
certbot --nginx -d "$DOMAIN" -m "$EMAIL" --agree-tos --non-interactive --redirect && ok "HTTPS enabled." || die "Certbot failed. Check DNS and that ports 80/443 are open."

ENV="$APP_DIR/.env"
if [[ -f "$ENV" ]]; then
  if grep -q '^APP_URL=' "$ENV"; then sed -i "s#^APP_URL=.*#APP_URL=\"https://${DOMAIN}\"#" "$ENV"; else echo "APP_URL=\"https://${DOMAIN}\"" >> "$ENV"; fi
  ok "APP_URL updated."
fi
command -v pm2 >/dev/null 2>&1 && pm2 restart ptero-js >/dev/null 2>&1 && ok "Panel restarted." || true
printf '\n\033[32m🎉 Done! Open https://%s\033[0m\n' "$DOMAIN"
