#!/bin/sh
set -eu

# Not filtered: when nginx refuses the configuration, the container ends before the filter writes.
nginx -t -q

# A container that is started again keeps the pipe.
[ -p /tmp/errors ] || mkfifo /tmp/errors
# One sed for each line: the one of this image holds its output back until the end.
while IFS= read -r line; do
  printf '%s\n' "$line" | sed -f /etc/nginx/conf.d/redact.sed
done </tmp/errors >&2 &
exec nginx -g 'daemon off;' 2>/tmp/errors
