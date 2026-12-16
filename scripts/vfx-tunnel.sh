#!/usr/bin/env bash
# VFX PANEL — one-command Cloudflare Tunnel (no open ports, free HTTPS)
#   bash scripts/vfx-tunnel.sh                       -> interactive
#   bash scripts/vfx-tunnel.sh quick                 -> random trycloudflare.com URL (no domain needed)
#   bash scripts/vfx-tunnel.sh token <TOKEN> <domain> -> your own domain (token from Cloudflare Zero Trust)
set -Eeuo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PM2_NAME="vfx-tunnel"

banner() {
  printf '\n\033[38;5;135m╦  ╦╔═╗═╗ ╦  ╔╦╗╦ ╦╔╗╔╔╗╔╔═╗╦  \033[0m\n\033[38;5;171m╚╗╔╝╠╣ ╔╩╦╝   ║ ║ ║║║║║║║║╣ ║  \033[0m\n\033[38;5;213m ╚╝ ╚  ╩ ╚═   ╩ ╚═╝╝╚╝╝╚╝╚═╝╩═╝\033[0m\n\033[38;5;141m by SOURAJITVFX • VFX STUDIO\033[0m\n\n'
}
ok()   { printf '\033[32m✔ %s\033[0m\n' "$*"; }
warn() { printf '\033[33m! %s\033[0m\n' "$*"; }
die()  { printf '\033[31m✘ %s\033[0m\n' "$*" >&2; exit 1; }

get_port() { local p; p="$(grep -E '^PORT=' "$APP_DIR/.env" 2>/dev/null | head -1 | cut -d= -f2 | tr -d '"' || true)"; echo "${p:-3000}"; }

install_cloudflared() {
  command -v cloudflared >/dev/null 2>&1 && { ok "cloudflared already installed ($(cloudflared --version | head -1))"; return; }
  local arch; case "$(uname -m)" in x86_64|amd64) arch=amd64;; aarch64|arm64) arch=arm64;; armv7l|armv6l) arch=arm;; *) die "Unsupported CPU: $(uname -m)";; esac
  local url="https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-${arch}"
  local dest=/usr/local/bin/cloudflared
  [[ -w /usr/local/bin ]] || { mkdir -p "$HOME/.local/bin"; dest="$HOME/.local/bin/cloudflared"; export PATH="$HOME/.local/bin:$PATH"; }
  echo "Downloading cloudflared (${arch})..."
  curl -fsSL "$url" -o "$dest" || die "Download failed. Check your internet connection."
  chmod +x "$dest"; ok "Installed cloudflared at $dest"
}

ensure_pm2() {
  command -v pm2 >/dev/null 2>&1 && return
  command -v npm >/dev/null 2>&1 || die "npm not found. Run: bash install.sh first."
  npm install -g pm2 >/dev/null 2>&1 || die "Could not install PM2 (try with sudo)."
}

set_app_url() {
  local url="$1" env="$APP_DIR/.env"
  [[ -f "$env" ]] || return 0
  if grep -q '^APP_URL=' "$env"; then sed -i "s#^APP_URL=.*#APP_URL=\"${url}\"#" "$env"; else echo "APP_URL=\"${url}\"" >> "$env"; fi
  ok "APP_URL set to ${url}"
  pm2 restart ptero-js >/dev/null 2>&1 && ok "Panel restarted." || warn "Restart the panel manually: bash install.sh restart"
}

banner
PORT="$(get_port)"
MODE="${1:-}"; TOKEN="${2:-}"; DOMAIN="${3:-}"
if [[ -z "$MODE" ]]; then
  echo "Panel port: ${PORT}"; echo "  [1] Quick tunnel   (free random https://xxxx.trycloudflare.com URL, no domain)"; echo "  [2] My own domain  (needs a Cloudflare tunnel token)"
  read -r -p "Choose 1 or 2: " c; [[ "$c" == "2" ]] && MODE=token || MODE=quick
fi
install_cloudflared; ensure_pm2
pm2 delete "$PM2_NAME" >/dev/null 2>&1 || true

if [[ "$MODE" == "quick" ]]; then
  pm2 start cloudflared --name "$PM2_NAME" -- tunnel --no-autoupdate --url "http://localhost:${PORT}" >/dev/null
  echo "Waiting for your public URL..."
  for _ in $(seq 1 30); do
    URL="$(pm2 logs "$PM2_NAME" --lines 80 --nostream 2>/dev/null | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1 || true)"
    [[ -n "$URL" ]] && break; sleep 1
  done
  [[ -n "${URL:-}" ]] || die "No URL yet. Check: pm2 logs ${PM2_NAME}"
  ok "Your panel is live at: ${URL}"; set_app_url "$URL"
else
  [[ -n "$TOKEN" ]] || read -r -p "Paste your Cloudflare tunnel token: " TOKEN
  [[ -n "$TOKEN" ]] || die "Token is required."
  [[ -n "$DOMAIN" ]] || read -r -p "Your domain/subdomain (e.g. panel.example.com): " DOMAIN
  pm2 start cloudflared --name "$PM2_NAME" -- tunnel --no-autoupdate run --token "$TOKEN" >/dev/null
  ok "Tunnel started under PM2 as '${PM2_NAME}'."
  echo; echo "In Cloudflare → Zero Trust → Networks → Tunnels → your tunnel → Public Hostname:"
  echo "   Hostname : ${DOMAIN}"; echo "   Service  : HTTP  localhost:${PORT}"
  [[ -n "$DOMAIN" ]] && set_app_url "https://${DOMAIN}"
fi
pm2 save >/dev/null 2>&1 || true
echo; ok "Done. Manage with: pm2 logs ${PM2_NAME} | pm2 restart ${PM2_NAME}"
