# Universal Pterodactyl Node.js runtime for public custom projects.
# Build with --build-arg NODE_VERSION=20|22|24.
ARG NODE_VERSION=22
FROM ghcr.io/pterodactyl/yolks:nodejs_${NODE_VERSION}

USER root
ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      git curl ca-certificates ffmpeg xz-utils tar unzip jq \
      python3 python3-pip make gcc g++ pkg-config \
 && apt-get clean \
 && rm -rf /var/lib/apt/lists/*

# Keep the upstream Pterodactyl entrypoint and container user.
WORKDIR /home/container
