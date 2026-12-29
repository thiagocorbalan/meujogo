#!/bin/sh
# Usage: check-ports.sh MAKE_TARGET PORT_VARIABLE...
# Each variable holds, in the environment, a port that the target is about to publish.
set -u

target=$1
shift
project=${COMPOSE_PROJECT_NAME:-meujogo}
tab=$(printf '\t')

port_of() {
  eval "printf '%s' \"\${$1:-}\""
}

containers_on() {
  docker ps --filter "publish=$1" --format '{{.Names}}{{"\t"}}{{.Label "com.docker.compose.project"}}' 2>/dev/null
}

# Only the addresses that clash with 127.0.0.1, or that `localhost` may reach first.
listener_on() {
  command -v ss >/dev/null || return 0
  ss -H -ltnp "sport = :$1" 2>/dev/null |
    awk '$4 ~ /^(127\.0\.0\.1|0\.0\.0\.0|\*|\[::\]|\[::1\]|\[::ffff:127\.0\.0\.1\]):[0-9]+$/' | head -n 1
}

is_ours() {
  containers_on "$1" | grep -q "$tab$project\$"
}

is_busy() {
  [ -n "$(containers_on "$1")" ] || [ -n "$(listener_on "$1")" ]
}

taken=" "
suggest() {
  candidate=$(($1 + 1))
  [ "$1" -ge 1024 ] || candidate=8088
  while is_busy "$candidate" || case "$taken" in *" $candidate "*) true ;; *) false ;; esac; do
    candidate=$((candidate + 1))
  done
  printf '%s' "$candidate"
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

if ! docker ps >/dev/null 2>&1; then
  echo "O Docker não respondeu. Abra o Docker e tente de novo." >&2
  exit 1
fi

for name in "$@"; do
  port=$(port_of "$name")
  case "$port" in
    '' | *[!0-9]*)
      echo "$name=$port não é uma porta. Use um número, como $name=8088." >&2
      exit 1
      ;;
  esac
  taken="$taken$port "
done

changes=""
changed=" "
for name in "$@"; do
  port=$(port_of "$name")
  if is_ours "$port" || ! is_busy "$port"; then continue; fi
  explain "$port" >&2
  other=$(suggest "$port")
  taken="$taken$other "
  changes="$changes $name=$other"
  changed="$changed$name "
done
[ -n "$changes" ] || exit 0

kept=""
for override in ${OVERRIDES:-}; do
  case "$changed" in *" ${override%%=*} "*) continue ;; esac
  case "$override" in *_PORT=* | API_ENV_FILE=*) kept="$kept $override" ;; esac
done
{
  echo
  echo "Para usar outra porta:"
  echo "  make $target$kept$changes"
} >&2
exit 1
