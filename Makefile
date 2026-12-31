HTTP_PORT ?= 80
WEB_PORT ?= 8080
API_PORT ?= 5000
DB_PORT ?= 5433
MAILPIT_SMTP_PORT ?= 1025
MAILPIT_UI_PORT ?= 8025
API_ENV_FILE ?= apps/api/.env

# zsh leaves the ~ of `API_ENV_FILE=~/...` as it is.
override API_ENV_FILE := $(patsubst ~/%,$(HOME)/%,$(API_ENV_FILE))
# A browser leaves the port 80 out of the origin.
with_port = $(1)$(if $(filter-out 80,$(2)),:$(2))

WEB_URL := $(call with_port,http://meujogo.localhost,$(HTTP_PORT))
API_URL := $(call with_port,http://api.meujogo.localhost,$(HTTP_PORT))
MAIL_URL := $(call with_port,http://mail.meujogo.localhost,$(HTTP_PORT))
HOST_UID := $(shell id -u)
HOST_GID := $(shell id -g)
LOCKFILE_HASH := $(shell cksum < pnpm-lock.yaml | cut -d ' ' -f 1)
DEV_IMAGE_TAG := $(shell { cat infra/docker/dev.Dockerfile; grep '"packageManager"' package.json; id -u; id -g; } | cksum | cut -d ' ' -f 1)
CHECKOUT_DIR := $(CURDIR)
OVERRIDES := $(MAKEOVERRIDES)
export

COMPOSE := docker compose --profile app -f docker-compose.yml
COMPOSE_LOCALHOST := $(COMPOSE) -f infra/compose.localhost.yml
# A variable left in the shell must not change what runs.
OFFLINE_FILE := $(and $(filter command,$(origin OFFLINE_SHELL)),$(filter on,$(OFFLINE_SHELL)),-f infra/compose.offline.yml)
EXPLAIN_FAILURE := { sh infra/scripts/explain-failure.sh; exit 1; }
TELL_OFFLINE = $(if $(OFFLINE_FILE),printf '\n%s\n' "Modo sem internet ligado. Mudou o código? Rode: make restart",:)
SHARED_PORTS := DB_PORT MAILPIT_SMTP_PORT MAILPIT_UI_PORT
# Docker would create a missing mount point in the project folder, owned by root.
MOUNT_POINTS := $(shell sed -n 's|^ *- meujogo-[a-z-]*:/app/||p' docker-compose.yml)

# A variable left in the shell must not choose the account nor the folder.
typed = [ "$(origin $(1))" = "command line" ] && [ -n "$$$(1)" ]

.DEFAULT_GOAL := help
.PHONY: help up up-localhost down restart ps logs superadmin import-uploads check-env mount-points

help:
	@echo "Meu Jogo no seu computador"
	@echo
	@echo "  make up                          sobe tudo em http://meujogo.localhost"
	@echo "  make up-localhost                sobe tudo em http://localhost:8080, para o Google e o celular por cabo"
	@echo "  make down                        para tudo, sem apagar os dados"
	@echo "  make restart                     reinicia a API, o web e o nginx, e espera ficarem prontos"
	@echo "  make ps                          mostra o que está no ar"
	@echo "  make logs                        mostra os logs; só um: make logs SERVICE=api"
	@echo "  make superadmin EMAIL=<e-mail>   promove uma conta que já existe"
	@echo "  make import-uploads FROM=<pasta> copia imagens antigas para o app"
	@echo
	@echo "Para testar sem internet: make up OFFLINE_SHELL=on, que também vale no up-localhost."
	@echo "Sobe a versão de produção: demora mais e não atualiza sozinha. Para voltar: make up"
	@echo
	@echo "Portas: HTTP_PORT, WEB_PORT, API_PORT, DB_PORT, MAILPIT_SMTP_PORT e MAILPIT_UI_PORT."
	@echo "Exemplo: make up HTTP_PORT=8088"

up: check-env mount-points
	@sh infra/scripts/check-ports.sh up HTTP_PORT $(SHARED_PORTS)
	@$(COMPOSE) $(OFFLINE_FILE) up -d --wait || $(EXPLAIN_FAILURE)
	@echo
	@echo "Web:      $(WEB_URL)"
	@echo "API:      $(API_URL)"
	@echo "E-mails:  $(MAIL_URL)"
	@$(TELL_OFFLINE)

up-localhost: WEB_URL := $(call with_port,http://localhost,$(WEB_PORT))
up-localhost: API_URL := $(call with_port,http://localhost,$(API_PORT))
up-localhost: MAIL_URL := $(call with_port,http://localhost,$(MAILPIT_UI_PORT))
up-localhost: check-env mount-points
	@sh infra/scripts/check-ports.sh up-localhost WEB_PORT API_PORT $(SHARED_PORTS)
	@$(COMPOSE_LOCALHOST) $(OFFLINE_FILE) up -d --wait || $(EXPLAIN_FAILURE)
	@echo
	@echo "Web:      $(WEB_URL)"
	@echo "API:      $(API_URL)"
	@echo "E-mails:  $(MAIL_URL)"
	@$(TELL_OFFLINE)
	@echo
	@echo "Celular por cabo:"
	@echo "  adb reverse tcp:$(WEB_PORT) tcp:$(WEB_PORT)"
	@echo "  adb reverse tcp:$(API_PORT) tcp:$(API_PORT)"

down:
	@$(COMPOSE) down

restart:
	@[ -n "$$($(COMPOSE) ps -aq api)" ] || { echo "O app não está no ar. Rode: make up" >&2; exit 1; }
	@$(COMPOSE) restart packages api web nginx
	@$(COMPOSE) up -d --wait --no-recreate || $(EXPLAIN_FAILURE)

ps:
	@$(COMPOSE) ps

logs:
	@$(COMPOSE) logs -f --tail 100 $(SERVICE)

superadmin:
	@$(call typed,EMAIL) || { echo "Diga o e-mail da conta: make superadmin EMAIL=voce@example.com" >&2; exit 1; }
	@[ -n "$$($(COMPOSE) ps -q --status running api)" ] || { echo "A API não está no ar. Rode antes: make up" >&2; exit 1; }
	@$(COMPOSE) exec -T -w /app/apps/api api node dist/promote-superadmin.js "$$EMAIL"

import-uploads: mount-points
	@$(call typed,FROM) && [ -d "$$FROM" ] || { echo "Não achei a pasta das imagens. Diga onde ela está: make import-uploads FROM=apps/api/uploads" >&2; exit 1; }
	@$(COMPOSE) run --rm -T --no-deps -v "$$(cd "$$FROM" && pwd):/import:ro" prepare sh infra/docker/import-uploads.sh

check-env:
	@[ -f "$$API_ENV_FILE" ] || { \
		echo "Falta o arquivo $$API_ENV_FILE, com as configurações da API."; \
		echo "  Primeira vez: cp apps/api/.env.example apps/api/.env, e preencha a BETTER_AUTH_SECRET"; \
		echo "  O arquivo está em outra pasta: make up API_ENV_FILE=/caminho/para/.env"; \
		exit 1; \
	} >&2

mount-points:
	@mkdir -p $(MOUNT_POINTS)
