#!/bin/sh
# Usage: check-ports.sh MAKE_TARGET PORT_VARIABLE...
# Each variable holds, in the environment, a port that the target is about to publish.
set -u

target=$1
shift
project=${COMPOSE_PROJECT_NAME:-meujogo}
tab=$(printf '\t')

value_of() {
  eval "printf '%s' \"\${$1:-}\""
}

publisher_of() {
  case "$1" in
    DB_PORT) echo db ;;
    MAILPIT_*) echo mailpit ;;
    *) echo nginx ;;
  esac
}

containers_on() {
  docker ps --filter "publish=$1" 2>/dev/null \
    --format '{{.Names}}{{"\t"}}{{.Label "com.docker.compose.project"}}{{"\t"}}{{.Label "com.docker.compose.service"}}'
}

# Only the addresses that clash with 127.0.0.1, or that `localhost` may reach first.
listener_on() {
  command -v ss >/dev/null || return 0
  ss -H -ltnp "sport = :$1" 2>/dev/null |
    awk '$4 ~ /^(127\.0\.0\.1|0\.0\.0\.0|\*|\[::\]|\[::1\]|\[::ffff:127\.0\.0\.1\]):[0-9]+$/' | head -n 1
}

# The container that will publish the port may already hold it: Compose keeps or replaces it.
is_ours() {
  containers_on "$2" | grep -q "$tab$project$tab$(publisher_of "$1")\$"
}

is_busy() {
  [ -n "$(containers_on "$1")" ] || [ -n "$(listener_on "$1")" ]
}

is_port() {
  case "$1" in
    '' | 0* | *[!0-9]* | ??????*) return 1 ;;
  esac
  [ "$1" -le 65535 ]
}

# "PORT:VARIABLE" of every port already chosen, between spaces.
taken=" "
owner_of() {
  case "$taken" in
    *" $1:"*) ;;
    *) return 1 ;;
  esac
  rest=${taken#*" $1:"}
  printf '%s' "${rest%% *}"
}

suggest() {
  candidate=$(($1 + 1))
  if [ "$1" -lt 1024 ] || [ "$1" -eq 65535 ]; then candidate=8088; fi
  while is_busy "$candidate" || owner_of "$candidate" >/dev/null; do
    candidate=$((candidate + 1))
  done
  printf '%s' "$candidate"
}

quote() {
  case "$1" in
    *[!A-Za-z0-9_./-]*) printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")" ;;
    *) printf '%s' "$1" ;;
  esac
}

explain() {
  container=$(containers_on "$1" | head -n 1 | cut -f 1)
  if [ -n "$container" ]; then
    echo "A porta $1 já está em uso pelo container $container."
    echo "  Para parar o container: docker stop $container"
    return
  fi
  owner=$(listener_on "$1" | sed -n 's/.*users:(("\([^"]*\)",pid=\([0-9]*\).*/\2 \1/p')
  if [ -n "$owner" ]; then
    echo "A porta $1 já está em uso pelo programa ${owner#* } (processo ${owner%% *})."
    echo "  Para parar o programa: kill ${owner%% *}"
    return
  fi
  echo "A porta $1 já está em uso por outro programa."
  echo "  Para descobrir qual: sudo ss -ltnp 'sport = :$1'"
}

for name in "$@"; do
  port=$(value_of "$name")
  if ! is_port "$port"; then
    echo "$name=$port não é uma porta. Use um número de 1 a 65535, como $name=8088." >&2
    exit 1
  fi
  if other=$(owner_of "$port"); then
    echo "$other e $name estão com a mesma porta, $port. Escolha uma diferente para cada." >&2
    exit 1
  fi
  taken="$taken$port:$name "
done

if ! docker ps >/dev/null 2>&1; then
  echo "O Docker não respondeu. Abra o Docker e tente de novo." >&2
  exit 1
fi

changes=""
changed=" "
for name in "$@"; do
  port=$(value_of "$name")
  if is_ours "$name" "$port" || ! is_busy "$port"; then continue; fi
  explain "$port" >&2
  other=$(suggest "$port")
  taken="$taken$other:$name "
  changes="$changes $name=$other"
  changed="$changed$name "
done
[ -n "$changes" ] || exit 0

kept=""
for override in ${OVERRIDES:-}; do
  name=${override%%=*}
  case "$changed" in *" $name "*) continue ;; esac
  case "$name" in
    # Read from its own variable: a path with spaces arrives here in pieces.
    API_ENV_FILE) kept="$kept API_ENV_FILE=$(quote "${API_ENV_FILE:-}")" ;;
    HTTP_PORT | WEB_PORT | API_PORT | DB_PORT | MAILPIT_SMTP_PORT | MAILPIT_UI_PORT)
      kept="$kept $name=$(quote "${override#*=}")"
      ;;
  esac
done
{
  echo
  echo "Para usar outra porta:"
  echo "  make $target$kept$changes"
} >&2
exit 1
