#!/bin/sh
set -eu

cd apps/web

# The volume is shared by both modes and by every checkout; a cache of another one is discarded.
if [ "$(cat .next/.cache-key 2>/dev/null)" != "$WEB_CACHE_KEY" ]; then
  find .next -mindepth 1 -delete
  printf '%s' "$WEB_CACHE_KEY" >.next/.cache-key
fi

if [ "${OFFLINE_SHELL:-}" = on ]; then
  node --run build
  exec node_modules/.bin/next start -p 8080
fi

exec node_modules/.bin/next dev -p 8080
