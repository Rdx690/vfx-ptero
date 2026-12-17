# Deploy VFX PANEL on Railway

This guide deploys the repository-root VFX PANEL web application from GitHub. Railway rebuilds the panel when you push commits to the branch connected to the service.

## 1. Connect the repository

1. In Railway, create a project and add a service from GitHub.
2. Select `Rdx690/vfx-ptero`, branch `main`, and use the repository root as the service root directory (do not choose `vfx-dom/`; that directory contains the separately uploaded archive project).
3. Railway detects the root `Dockerfile` and builds the app. Set the service healthcheck path to `/healthz` in the service's deployment settings. The app listens on Railway's injected `PORT`.
4. Connect a Railway-managed volume to the service and mount it at **`/app/storage` before the first deployment**. The SQLite database, uploads, backups, server files, logs, and generated panel secrets are stored there. Without this volume, those files can disappear on redeploy.
5. Set the variables below, then deploy. In the service settings, enable automatic deployments from `main` if they are not already enabled.

Railway's GitHub source integration deploys new commits automatically. Its service filesystem is otherwise ephemeral; a volume is needed for persistent data. See [Railway services](https://docs.railway.com/services) and [deployment reference](https://docs.railway.com/deployments/reference).

## 2. Required Railway variables

Add these in the Railway service's **Variables** tab. Keep all secrets private; do not commit real values into GitHub.

```env
NODE_ENV=production
APP_NAME=VFX PANEL
APP_URL=https://YOUR-RAILWAY-DOMAIN
REGISTRATION_ENABLED=0

DB_CONNECTION=sqlite
ALLOW_SQLITE_DEV_FALLBACK=false
SQLITE_PATH=/app/storage/database.sqlite
STORAGE_DIR=/app/storage
SERVERS_DIR=/app/storage/servers
BACKUPS_DIR=/app/storage/backups
LOGS_DIR=/app/storage/logs
JAVA_RUNTIME_DIR=/app/storage/java

ADMIN_EMAIL=your-admin@gmail.com
ADMIN_USERNAME=your-admin-username
ADMIN_PASSWORD=use-a-unique-password-at-least-12-characters
ADMIN_NAME_FIRST=Panel
ADMIN_NAME_LAST=Admin

APP_KEY=GENERATE_A_RANDOM_64_HEX_CHARACTER_VALUE
JWT_SECRET=GENERATE_A_DIFFERENT_RANDOM_64_HEX_CHARACTER_VALUE
```

Generate independent secret values locally with:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Do not set `PORT` yourself unless Railway specifically instructs you to; the server already reads Railway's injected `PORT` and binds to `0.0.0.0`.

On the first boot against an empty database, the app creates the root administrator from `ADMIN_EMAIL`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD`. Set all three together. `ADMIN_PASSWORD` must be 12–128 characters. The app hashes it before storing it. **Later deployments do not reset or replace existing user passwords from environment variables.** Back up the database/volume before making storage changes.

If the database already has users, the bootstrap is skipped. If first-admin variables are omitted, the regular `/auth/setup` screen remains available. Keep public registration disabled for a private control panel.

## 3. Optional Gmail SMTP variables

Gmail requires 2-Step Verification and a Google **App Password**. Do not put your normal Gmail password in Railway. Create an App Password in your Google Account security settings, then set:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-admin@gmail.com
SMTP_PASSWORD=your-16-character-google-app-password
SMTP_ENCRYPTION=tls
SMTP_FROM_ADDRESS=your-admin@gmail.com
SMTP_FROM_NAME=VFX PANEL
```

Environment-based SMTP values take precedence over values saved in **Admin → VFX Settings → Mail**. Leave them unset if you prefer to configure SMTP from the panel.

## 4. Check the deployment

After the deploy becomes healthy, open the Railway-provided HTTPS domain. Log in using the bootstrap admin username and password. The health endpoint is:

```text
https://YOUR-RAILWAY-DOMAIN/healthz
```

It returns JSON with `ok: true` when the web service can reach its database.

To get automatic panel deploys, connect the GitHub repository and `main` branch as the Railway service source. A push to that branch triggers the Railway deployment; uploading a code change to GitHub alone does not deploy anything until this Railway connection is set up.

## Important server-hosting boundary

This repo's server manager launches Node.js/Python applications as **local child processes**, not as isolated Railway services or per-server containers. Railway can expose raw TCP ports using its [TCP Proxy](https://docs.railway.com/networking/tcp-proxy), but this panel does not automatically provision Railway services or TCP proxies for each server. The panel's **Create Server** function creates/starts a local server process in the panel service; it does not create an independent Railway deployment.

Use this Railway setup as a private panel/control-plane preview with public registration off and only trusted administrators. Do not use it as shared, untrusted multi-tenant hosting: server code runs in the same service environment as the panel. For production hosting of users' arbitrary Node/Python/Minecraft workloads, use isolated worker nodes/containers (for example, a dedicated VPS with a supported container runtime and appropriate network allocations). This repository does not yet contain Railway API provisioning or isolated remote-worker integration.
