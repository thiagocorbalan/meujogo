#!/bin/sh
set -eu

pnpm install --frozen-lockfile
cd apps/api
node_modules/.bin/drizzle-kit migrate
