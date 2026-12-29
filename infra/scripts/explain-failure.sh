#!/bin/sh
# Says which service kept the app from starting.
set -u

project=${COMPOSE_PROJECT_NAME:-meujogo}
tab=$(printf '\t')

services() {
  docker ps --all \
    --filter "label=com.docker.compose.project=$project" \
    --filter label=com.docker.compose.oneoff=False \
    --format '{{.Label "com.docker.compose.service"}}{{"\t"}}{{.Status}}'
}

not_ready() {
  echo "O serviço $1 não ficou pronto."
  echo "  Veja o motivo: make logs SERVICE=$1"
}

explain() {
  while IFS="$tab" read -r service status; do
    case "$status" in
      "Exited (78)"*)
        invalid=$(docker logs --tail 1 "$project-$service-1" 2>&1)
        echo "$invalid"
        echo "  Corrija em ${API_ENV_FILE:-apps/api/.env} e rode o comando de novo."
        case "$invalid" in
          *BETTER_AUTH_SECRET*) echo "  Para gerar a BETTER_AUTH_SECRET: openssl rand -base64 32" ;;
        esac
        ;;
      # Ended well, or was told to stop.
      "Exited (0)"* | "Exited (130)"* | "Exited (143)"*) ;;
      Exited* | Restarting* | Dead*)
        echo "O serviço $service parou com erro."
        echo "  Veja o motivo: make logs SERVICE=$service"
        ;;
      *"(unhealthy)"*) not_ready "$service" ;;
    esac
  done
}

# Cut short by the failure of another service, unless there is no other to blame.
explain_starting() {
  while IFS="$tab" read -r service status; do
    case "$status" in
      *"(health: starting)"*) not_ready "$service" ;;
    esac
  done
}

found=$(services)
message=$(echo "$found" | explain)
[ -n "$message" ] || message=$(echo "$found" | explain_starting)
echo >&2
echo "${message:-O app não subiu. O motivo está na mensagem do Docker acima.}" >&2
