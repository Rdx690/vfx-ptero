# VFX PANEL — Domain, Tunnel, SMTP & Google login setup

Owner: **SOURAJITVFX** • VFX STUDIO

## 1. Install the panel (one command)

```bash
git clone https://github.com/Rdx690/vfx-ptero.git && cd vfx-ptero && bash install.sh
```
Menu → `[1] Panel Install`. When it finishes you see the VFX banner and **INSTALLATION SUCCESS**.

## 2A. Domain with Cloudflare Tunnel (no open ports, free HTTPS) — easiest

1. Cloudflare → **Zero Trust → Networks → Tunnels → Create tunnel → Cloudflared**.
2. Copy the **token** shown in the install command (the long text after `--token`).
3. On your server:
   ```bash
   bash scripts/vfx-tunnel.sh token <TOKEN> panel.yourdomain.com
   ```
4. In the tunnel → **Public Hostname → Add**: hostname `panel.yourdomain.com`, service `HTTP`, URL `localhost:3000` (use your panel port).
5. Done: open `https://panel.yourdomain.com`. `APP_URL` is updated automatically.

No domain yet? `bash scripts/vfx-tunnel.sh quick` gives a free `https://xxxx.trycloudflare.com` link.

To expose a **server's app port** (for example a website running on port 3002), add another Public Hostname in the same tunnel: `app.yourdomain.com` → `HTTP localhost:3002`.

## 2B. Domain with Nginx + SSL (public VPS)

1. DNS: create an **A record** `panel.yourdomain.com` → your VPS IP.
2. `sudo bash scripts/vfx-domain.sh panel.yourdomain.com you@email.com`
   (or installer menu → `[6] Domain + SSL`). Ports 80 and 443 must be open.

## 3. SMTP (emails: password reset, welcome)

Admin → **VFX Settings → SMTP**.

| Provider | Host | Port | Encryption |
|---|---|---|---|
| Gmail (use an App Password) | smtp.gmail.com | 587 | STARTTLS |
| Brevo | smtp-relay.brevo.com | 587 | STARTTLS |
| Zoho | smtp.zoho.in | 465 | SSL |

Save, then press **Send test email**. Password-reset emails use this automatically.

## 4. Google login

1. https://console.cloud.google.com → APIs & Services → **Credentials → Create OAuth client ID → Web application**.
2. Authorized redirect URI: `https://panel.yourdomain.com/auth/google/callback`
3. Admin → **VFX Settings → Google login**: paste Client ID + secret, set **Enabled**, save.
4. Make sure `APP_URL` in `.env` is your public https URL.

## 5. Coins, referral, WhatsApp

Admin → **VFX Settings**: daily reward, streak bonus, referral rewards, server plans (JSON), max servers per user and the WhatsApp channel link. Users open `/earn` (or the floating **Earn Coins** button inside the panel).

## 6. Updates

`bash update.sh` pulls the newest version from `Rdx690/vfx-ptero`. Admin → VFX Settings shows when a new version exists.
