FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends git openssh-client python3 python3-venv python3-pip ca-certificates curl xz-utils \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

# Keep bundled theme assets outside /app/storage so the Railway volume cannot mask them.
COPY storage/browser/installed/nooktheme /opt/vfx-panel-bundled/nooktheme
COPY . .
RUN npm run build \
    && npm prune --omit=dev \
    && mkdir -p /app/storage/servers /app/storage/backups /app/storage/logs /app/storage/java

COPY docker-entrypoint.sh /usr/local/bin/vfx-panel-entrypoint
RUN chmod 755 /usr/local/bin/vfx-panel-entrypoint

ENV NODE_ENV=production \
    DB_CONNECTION=sqlite \
    REGISTRATION_ENABLED=0 \
    ALLOW_SQLITE_DEV_FALLBACK=false \
    SQLITE_PATH=/app/storage/database.sqlite \
    STORAGE_DIR=/app/storage \
    SERVERS_DIR=/app/storage/servers \
    BACKUPS_DIR=/app/storage/backups \
    LOGS_DIR=/app/storage/logs \
    JAVA_RUNTIME_DIR=/app/storage/java

EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/vfx-panel-entrypoint"]
CMD ["npm", "start"]
