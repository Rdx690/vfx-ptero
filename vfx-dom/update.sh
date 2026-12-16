#!/usr/bin/env bash
# VFX Studio updater: github.com/Rdx690/vfx-dom se latest code. .env aur data safe rehta hai.
set -euo pipefail
cd "$(dirname "$0")"
main() {
  REPO="${VFX_REPO:-https://github.com/Rdx690/vfx-dom.git}"
  BRANCH="${VFX_BRANCH:-main}"
  stamp=$(date +%Y%m%d-%H%M%S)
  mkdir -p storage/backups
  files=()
  for f in .env storage/database.sqlite storage/.panel-secrets.json; do [ -f "$f" ] && files+=("$f"); done
  [ ${#files[@]} -gt 0 ] && (umask 077; tar -czf "storage/backups/pre-update-$stamp.tar.gz" "${files[@]}")
  if [ ! -d .git ]; then
    git init -q
    git remote add origin "$REPO"
    git fetch -q origin "$BRANCH"
    git reset -q --hard "origin/$BRANCH"
    git branch -q -M "$BRANCH"
  else
    git remote set-url origin "$REPO"
    git fetch -q origin "$BRANCH"
    git merge --ff-only "origin/$BRANCH" || { echo "Local changes ki wajah se update ruka. 'git status' dekho."; exit 1; }
  fi
  bash vfx-setup.sh
  echo "Update complete. Ab 'restart' chalao."
}
main "$@"; exit
