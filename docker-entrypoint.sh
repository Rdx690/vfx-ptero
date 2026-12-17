#!/bin/sh
set -eu

bundled_theme=/opt/vfx-panel-bundled/nooktheme
installed_theme=/app/storage/browser/installed/nooktheme
if [ ! -d "$installed_theme" ] && [ -d "$bundled_theme" ]; then
    mkdir -p /app/storage/browser/installed
    cp -a "$bundled_theme" "$installed_theme"
fi

exec "$@"
