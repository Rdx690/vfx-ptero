# VFX PANEL changelog (VFX STUDIO)

## 1.16.0
* Fix: `npm error ERESOLVE` (peer dependency conflict, e.g. baileys + jimp) — install now retries with `--legacy-peer-deps` (panel, servers and eggs).
* New: coins dashboard `/earn` (daily rewards, streak, referral, WhatsApp task, server creation with coins).
* New: Google login, SMTP mailer (password reset + welcome), Admin → VFX Settings, update check.
* New: VFX colour banner + loading animation (console, boot log, installer); tunnel + domain scripts; more eggs.


## Branding
* Product name **VFX PANEL**, owner **SOURAJITVFX**, studio **VFX STUDIO** (UI footers, installer, package, docs, console).
* New logo + full favicon set generated from the VFX PANEL logo; logo shown in admin header and login/register.

## New
* `/auth/login`, `/auth/register` and `/auth/setup` redesigned (neon VFX theme, responsive, password meter, 2FA step).
* `POST /auth/register` with validation, duplicate checks, rate-limit and honeypot; admin toggle *Public Registration*.

## Fixes
* `npm start` ran `node server.ts`, which cannot resolve the project's extension-less imports. It now runs `tsx server.ts`.
* **Python Generic**: the *Startup File* variable was ignored (command was hard-coded to `main.py`). Startup is now `python3 {{STARTUP_FILE}}`; *Additional Python packages* now work without a `requirements.txt`; pip options in the package list are rejected.
* **Node.js Generic**: apps without a `start` script now fall back to `node <Startup File>`; the panel no longer reinstalls on every start for apps with no dependencies; generated `package.json` follows the *Startup File* variable; *Additional Node packages* variable added.
* Existing databases are upgraded automatically on boot (legacy startup commands, missing variables, default panel name).
* `.env.example`: SQLite fallback enabled so the panel boots without MySQL.
* Removed `storage/.panel-secrets.json` from the archive (it contained live signing secrets); it is generated per install and now git-ignored. **If you ever ran the old zip on a public server, regenerate APP_KEY / JWT_SECRET.**
* Removed a stray favicon archive.
