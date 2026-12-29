FROM node:24.14.0-bookworm-slim

# Nest needs `ps` to stop the old process at each reload.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends procps \
  && rm -rf /var/lib/apt/lists/*

ARG HOST_UID=1000
ARG HOST_GID=1000

ENV COREPACK_HOME=/opt/corepack \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    HOME=/home/dev

WORKDIR /app
COPY package.json ./

# A new volume takes the owner of the folder it covers, so each mount point is created here.
RUN corepack enable \
  && corepack install \
  && (getent group "$HOST_GID" || groupadd --gid "$HOST_GID" dev) \
  && (getent passwd "$HOST_UID" || useradd --uid "$HOST_UID" --gid "$HOST_GID" --home-dir "$HOME" dev) \
  && mkdir -p "$HOME" /data/uploads \
    node_modules \
    apps/api/node_modules \
    apps/styleguide/node_modules \
    apps/web/.next \
    apps/web/node_modules \
    packages/engines/node_modules \
    packages/eslint-config/node_modules \
    packages/shared/node_modules \
    packages/ui/node_modules \
  && chown -R "$HOST_UID:$HOST_GID" "$HOME" "$COREPACK_HOME" /app /data

USER ${HOST_UID}:${HOST_GID}
