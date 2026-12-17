# VFX Universal Node.js Runtime

This runtime is intended for public Pterodactyl servers that run different user-owned Node.js projects.

## Included system tools

- Git and cURL for setup scripts that clone/download at runtime
- FFmpeg, tar, xz, unzip and certificates
- Python 3, pip, make, GCC/G++ and pkg-config for native npm modules

## Images

After the GitHub Actions workflow publishes them, use:

- `ghcr.io/rdx690/vfx-nodejs-runtime:20`
- `ghcr.io/rdx690/vfx-nodejs-runtime:22`
- `ghcr.io/rdx690/vfx-nodejs-runtime:24`

The workflow builds AMD64 and ARM64 images. The first workflow run must finish successfully before selecting these image names in Pterodactyl.

## Important

This fixes missing operating-system tools such as `git: not found` and `curl: not found`. It cannot guarantee that every third-party bot works: each project still needs a valid start file, compatible Node version, correct environment variables, network access and valid dependencies.

Keep each customer's server in its own Pterodactyl container with resource limits. Do not run untrusted customer install scripts as root.