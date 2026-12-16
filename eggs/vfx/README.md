# VFX PANEL eggs (PTDL_v2)

Fixed versions of the generic Node.js and Python eggs. Import with **Admin → Nests → Import Egg**.

## Node.js Generic (VFX)
| Problem in the original | Fix |
|---|---|
| `[[ "${MAIN_FILE}" == "*.js" ]]` is a literal string compare, so it was never true and **every** app (even `.js`) was started with `ts-node --esm`, which is not in the image | Real glob test: `.ts` runs with `tsx`, everything else with `node` |
| `{{AUTO_UPDATE}} == "1"` was unquoted | Quoted |
| `NODE_ARGS` was placed after the script (passed to the app, not to node) | Placed before the script |
| Startup "done" text was the placeholder `change this text 1/2`, so the console stayed on *Starting* forever | Matches the `[VFX PANEL] Starting Node.js application` line the startup prints |
| Missing main file just crashed with a Node stack trace | Clear error message and exit 1 |
| Install script cloned `.git` with an empty Git address and failed the whole install | Empty address = skip clone (upload files yourself) |
| Stray quote in branch log line, `npm install npm@latest -g` on every install, deprecated `--production` | Removed / replaced |
| `MAIN_FILE` max 16 chars (blocked `src/index.ts`) | max 128 |
| Docker images Node 12-19 (EOL) | Node 20, 22, 24, 25 |

## Python Generic (VFX)
| Problem in the original | Fix |
|---|---|
| Installer container `python:3.8-slim-bookworm` (EOL) | `python:3.12-slim-bookworm` |
| Empty Git address broke the install | Skip clone |
| Output buffered, console updates late | Runs `python -u` |
| Startup "done" was a placeholder | Matches `[VFX PANEL] Starting Python application` |
| Missing app file gave a raw Python error | Clear error message |
| Python 2.7 / 3.7 / 3.8 images | 3.10 - 3.13 |
