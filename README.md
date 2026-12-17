<p align="center"><img src="frontend/public/assets/vfx/logo.png" width="160" alt="VFX PANEL"></p>

# VFX PANEL

**Owner: SOURAJITVFX • VFX STUDIO 2026**

A lightweight, Pterodactyl-compatible panel (single process, Node.js + TypeScript) for hosting generic **Node.js** and **Python** applications. It keeps the real Pterodactyl 1.15.2 client/admin experience — dashboard, console, file manager, backups, schedules, databases, subusers, API keys, 2FA — and adds a modern VFX login / register screen.

> Based on Pterodactyl Panel v1.15.2 (MIT). See [LICENSE](LICENSE).

## Quick start

```bash
git clone https://github.com/Rdx690/vfx-ptero.git
cd vfx-ptero
bash install.sh
```

The installer sets up Node.js 22+, Python 3, PM2, SQLite, dependencies and the administrator account.

Development:

```bash
npm install
cp .env.example .env
npx tsx scripts/cli.ts seed
npm run dev          # or: npm start
```

Open `http://localhost:3000`. On first run you are sent to **/auth/setup** to create the root administrator.

## What's new in 1.16

* **Coins dashboard** (`/earn`): daily reward + streak, referral links, WhatsApp channel task, create Node.js / Python servers with coins — liquid-glass UI.
* **Google login**, **SMTP email** (password reset, welcome) and every reward/plan setting in *Admin → VFX Settings*.
* VFX colour banner + loading animation in every server console on start / install, in the boot log and in the installers.
* `npm ERESOLVE` peer-dependency conflicts are retried automatically with `--legacy-peer-deps`.
* One-command **Cloudflare tunnel** and **Nginx + SSL domain** scripts — see [docs/DOMAIN_SETUP.md](docs/DOMAIN_SETUP.md).

## Railway deployment

Deploy the repository root using the included Dockerfile. See [RAILWAY_DEPLOY.md](RAILWAY_DEPLOY.md) for GitHub auto-deploy, persistent volume, first-admin environment variables, Gmail SMTP App Password setup, and the limits of running user servers on Railway.

## Login & registration

| URL | Purpose |
|---|---|
| `/auth/login` | VFX login (username or email, 2FA step built in) |
| `/auth/register` | Public sign-up (creates a normal, non-admin user) |
| `/auth/setup` | First-run administrator creation (locked once a user exists) |

Registration can be switched off in **Admin → Settings → Public Registration**, or by default with `REGISTRATION_ENABLED=0` in `.env`. Sign-up is rate-limited (10 per 15 min per IP) and has a honeypot field.

## Runtime templates (built-in local engine)

* **Node.js Generic** — runs `npm start` when `package.json` has a `start` script, otherwise `node <Startup File>`. Extra packages via *Additional Node packages*.
* **Python Generic** — runs `python3 {{STARTUP_FILE}}` inside a per-server virtualenv; installs `requirements.txt` and *Additional Python packages*.

## Eggs for a real Pterodactyl + Wings + Docker setup

Import these in **Admin → Nests → Import Egg**:

* `eggs/vfx/egg-nodejs-generic.json` — fixed Node.js egg
* `eggs/vfx/egg-python-generic.json` — fixed Python egg
* `eggs/vfx/egg-*.json` — also Bun, Deno, TypeScript, Java, PHP, Discord Bot (Node.js) and Discord Bot (Python)
* `eggs/sourajitvfx/json/*.json` — original multi-language set ([guide](docs/SOURAJITVFX_MULTI_LANGUAGE_EGG_GUIDE.md))

See [eggs/vfx/README.md](eggs/vfx/README.md) for what was fixed.

## Installer shortcuts

| Command | Action |
|---|---|
| `bash install.sh` | Interactive install/update/admin menu |
| `bash install.sh status` | Show panel, Node.js, Python 3 and PM2 status |
| `bash install.sh start` / `stop` / `restart` | Control the panel service |

## CLI

```bash
npx tsx scripts/cli.ts migrate
npx tsx scripts/cli.ts seed
npx tsx scripts/cli.ts create-admin <email> <user> <pass>
npx tsx scripts/cli.ts db-backup
npx tsx scripts/cli.ts db-restore <path-to-sql>
```

## Credits

VFX PANEL by **SOURAJITVFX** (VFX STUDIO). Pterodactyl® is a trademark of Pterodactyl Software; this project is independent and not affiliated with it.
