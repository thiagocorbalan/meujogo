#!/bin/sh
set -eu

node infra/docker/check-env.mjs

cd apps/api
# Nest follows its own code and the types of the packages; Node follows the code of the packages.
exec node_modules/.bin/nest start --watch --exec \
  "node --watch-preserve-output --watch-path=../../packages/shared/dist --watch-path=../../packages/engines/dist"
