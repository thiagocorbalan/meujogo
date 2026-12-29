# Meu Jogo

App para organizar a pelada semanal: presença, sorteio de times, partida ao vivo, placar, ELO e temporada.

Monorepo pnpm + Turbo, Node 22.9 ou mais novo.

| Pasta | Pacote | O que é |
|---|---|---|
| `apps/web` | `@meujogo/web` | Front em Next.js (App Router), porta 8080 |
| `apps/api` | `@meujogo/api` | API em NestJS, porta 5000 |
| `apps/styleguide` | `@meujogo/styleguide` | Vitrine do design system, porta 5173 |
| `packages/engines` | `@meujogo/engines` | Regras de cálculo puras (sorteio, placar, ELO, estatísticas) |
| `packages/shared` | `@meujogo/shared` | Schemas Zod da API, usados pelo web e pela API |
| `packages/ui` | `@meujogo/ui` | Design system: tema, componentes shadcn/ui sobre Base UI, componentes de tela, ícones MDI |
| `packages/brand` | `@meujogo/brand` | Logo, padrões gráficos e emblemas em arquivo final |
| `packages/eslint-config` | `@meujogo/eslint-config` | Configuração de ESLint compartilhada (`base`, `node`, `react`) |

## Rodar com Docker

Você só precisa do Docker e do `make`. O Node é opcional.

Na primeira vez, crie o arquivo de configuração da API e preencha a `BETTER_AUTH_SECRET`. O comando `openssl rand -base64 32` gera um valor.

```sh
cp apps/api/.env.example apps/api/.env
```

Depois, é só um comando. A primeira vez demora mais, porque baixa tudo.

```sh
make up
```

| O que abrir             | Endereço                      |
| ----------------------- | ----------------------------- |
| App                     | http://meujogo.localhost      |
| API                     | http://api.meujogo.localhost  |
| E-mails que o app envia | http://mail.meujogo.localhost |

Salvou um arquivo, o app atualiza sozinho.

| Comando                                     | O que faz                                                   |
| ------------------------------------------- | ----------------------------------------------------------- |
| `make up`                                   | sobe tudo; pode repetir quando quiser                       |
| `make down`                                 | para tudo; os dados e as imagens ficam guardados            |
| `make logs`                                 | mostra os logs; só da API: `make logs SERVICE=api`          |
| `make ps`                                   | mostra o que está no ar                                     |
| `make restart`                              | reinicia a API, o web e o nginx                             |
| `make superadmin EMAIL=voce@example.com`    | transforma em superadmin uma conta que já existe            |
| `make import-uploads FROM=apps/api/uploads` | copia para o app as imagens de quando ele rodava sem Docker |

A cópia das imagens não muda a pasta de origem nem troca uma imagem que já está no app.

### Google e celular por cabo

O Google só aceita endereço `http` quando ele é `localhost`. Para entrar com o Google, ou para abrir o app no celular ligado por cabo, use:

```sh
make up-localhost
```

O app fica em http://localhost:8080, a API em http://localhost:5000 e os e-mails em http://localhost:8025. Os dados são os mesmos. Para voltar, rode `make up`. Fica no ar um modo por vez.

No celular Android, com a depuração USB ligada, rode os comandos abaixo e abra http://localhost:8080 nele:

```sh
adb reverse tcp:8080 tcp:8080
adb reverse tcp:5000 tcp:5000
```

### Se algo der errado

- **Porta ocupada.** O `make up` diz quem usa a porta e mostra o comando para trocar, como `make up HTTP_PORT=8088`. O endereço passa a ser http://meujogo.localhost:8088. O Google só funciona com a API na porta 5000.
- **Dependência nova ou `git pull`.** Rode `make up` de novo.
- **Mudou o `apps/api/.env`.** Rode `make up` de novo.
- **O endereço não abre.** Veja com `make ps` se tudo está `healthy`, e o erro com `make logs`. Se só o `meujogo.localhost` não abre, use o Chrome ou o Firefox, ou rode `make up-localhost`.
- **O `.env` está em outra pasta.** Diga onde: `make up API_ENV_FILE=/caminho/para/.env`.

## Rodar sem Docker

O Docker entra só para o banco e os e-mails. Pare antes o app do Docker, com `make down`: os dois gravam nos mesmos arquivos.

```sh
corepack enable          # usa o pnpm fixado em package.json
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
docker compose up -d                  # banco na porta 5433 e e-mails em http://localhost:8025

pnpm dev                              # web, api e styleguide juntos
pnpm --filter @meujogo/api dev        # só a API: http://localhost:5000/health
pnpm --filter @meujogo/web dev        # só o web: http://localhost:8080

pnpm lint && pnpm typecheck && pnpm test && pnpm build   # o gate
```

Os e-mails do app local chegam no Mailpit, em http://localhost:8025. A API envia para ele com `SMTP_HOST=localhost` e `SMTP_PORT=1025` no `apps/api/.env`, só em desenvolvimento e sem o Resend configurado (`RESEND_API_KEY` e `EMAIL_FROM`). Com `SMTP_HOST` e `SMTP_PORT` vazias, o e-mail sai no log da API.

`engines` e `shared` são compilados para `dist/`; o `dev` de cada app compila as dependências antes de subir. Depois de editar um desses pacotes, rode `pnpm build` (ou reinicie o `dev`).

O protótipo NestJS + Nuxt está congelado na branch `prototype-final` (tag `prototype-v1`).
