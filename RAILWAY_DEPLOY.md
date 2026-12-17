# Deploy VFX PANEL on Railway

This guide deploys the repository-root VFX PANEL web application from GitHub. Once Railway is connected to `Rdx690/vfx-ptero` on `main`, pushes to that branch can trigger automatic panel redeploys.

## 1. Connect the repository

1. In Railway, create a project and add a service from GitHub.
2. Select `Rdx690/vfx-ptero`, branch `main`, and repository root as the service root directory. Do not select `vfx-dom/`; that is a separately uploaded archive project.
3. Railway detects the root `Dockerfile`. Set the service healthcheck path to `/healthz`; the app listens on Railway's injected `PORT` and binds to `0.0.0.0`.
4. Add a Railway volume and mount it at **`/app/storage` before the first deployment**. The SQLite database, uploads, backups, server files, logs, generated panel secrets, and installed browser themes use persistent storage. Without the volume, those files may be lost on redeploy.
5. Enter the three admin variables below. The Docker image supplies the SQLite, storage paths, production mode, and registration-disabled defaults automatically.
6. Enable automatic deployments from `main` in the Railway service settings if they are not already enabled.

Railway's filesystem outside the mounted volume is ephemeral. See [Railway services](https://docs.railway.com/services) and [deployment reference](https://docs.railway.com/deployments/reference).

## 2. The only required Railway variables

Add these three values in the service's **Variables** tab. Do not commit real credentials into GitHub.
The repository also includes a blank raw template: [`RAILWAY.env.example`](RAILWAY.env.example).

```env
ADMIN_EMAIL=your-admin@gmail.com
ADMIN_USERNAME=your-admin-username
ADMIN_PASSWORD=your-unique-password-at-least-12-characters
```

All three must be set together. On an empty database, the panel creates this first account as the root administrator and stores a bcrypt password hash. The password must be 12–128 characters. Redeploys do not replace or reset existing users' passwords. If the database already contains users, first-admin bootstrap is skipped; if all three variables are omitted, the normal `/auth/setup` flow remains available.

The container automatically selects SQLite, creates the database and required directories under `/app/storage`, generates `APP_KEY` and `JWT_SECRET` on first boot, and keeps those generated secrets in the mounted volume. It also defaults `REGISTRATION_ENABLED=0`; the environment override disables password and Google OAuth registration even if a prior database setting enabled it. To override the default deliberately, set `REGISTRATION_ENABLED=1` in Railway. No manual `APP_KEY`, `JWT_SECRET`, `APP_URL`, `PORT`, or storage-path variables are needed. If Railway provides `RAILWAY_PUBLIC_DOMAIN`, the app automatically uses it for HTTPS links.

Back up the Railway volume before deleting, replacing, or changing its mount path.

## 3. Optional outgoing Gmail mail

The admin email above is for the panel account; it does **not** by itself authenticate the app to Gmail for sending mail. Gmail SMTP requires a Google **App Password**, which cannot safely or automatically be created by the panel. If you want outgoing email, first enable 2-Step Verification and create an App Password in your Google Account, then add these optional Railway variables:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-gmail-address@gmail.com
SMTP_PASSWORD=your-16-character-google-app-password
SMTP_ENCRYPTION=tls
SMTP_FROM_ADDRESS=your-gmail-address@gmail.com
SMTP_FROM_NAME=VFX PANEL
```

Never use your regular Gmail password. These environment values take precedence over mail values saved in **Admin → VFX Settings → Mail**. Leave SMTP variables unset if outgoing email is not needed.

## 4. Check deployment and auto-deploy

After deployment becomes healthy, open the Railway-provided HTTPS domain and sign in with the admin username/password. Verify the endpoint:

```text
https://YOUR-RAILWAY-DOMAIN/healthz
```

A healthy response includes `ok: true`. For auto-deploy, the service must be connected to this GitHub repository and `main` branch, with automatic deployments enabled. A GitHub push alone cannot deploy until that Railway connection is configured.

## Important server-hosting boundary

This repo's server manager launches Node.js/Python applications as **local child processes**, not as isolated Railway services or per-server containers. Railway can expose raw TCP ports using its [TCP Proxy](https://docs.railway.com/networking/tcp-proxy), but this panel does not automatically provision Railway services or TCP proxies per server. The panel's **Create Server** function creates/starts a local server process in the panel service; it does not create an independent Railway deployment.

Use this Railway setup as a private panel/control-plane preview with public registration off and only trusted administrators. Do not use it as shared, untrusted multi-tenant hosting: server code runs in the same service environment as the panel. Production hosting for arbitrary user workloads needs isolated worker nodes/containers and appropriate network allocations; this repository does not yet contain Railway API provisioning or isolated remote-worker integration.
