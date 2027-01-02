# Meu Jogo

App para organizar a pelada semanal: presença, sorteio de times, partida ao vivo, placar, ELO e temporada.

Monorepo pnpm + Turbo, Node 22.18 ou mais novo.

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
| `make restart`                              | reinicia a API, o web e o nginx, e espera ficarem prontos   |
| `make superadmin EMAIL=voce@example.com`    | transforma em superadmin uma conta que já existe            |
| `make import-uploads FROM=apps/api/uploads` | copia para o app as imagens de quando ele rodava sem Docker |

Para parar, use sempre o `make down`. O `docker compose down` sozinho deixa parte do app no ar.

A cópia das imagens não muda a pasta de origem nem troca uma imagem que já está no app.

### Google e celular por cabo

O Google só aceita endereço `http` quando ele é `localhost`. Para entrar com o Google, ou para abrir o app no celular ligado por cabo, use:

```sh
make up-localhost
```

O app fica em http://localhost:8080, a API em http://localhost:5000 e os e-mails em http://localhost:8025. Os dados são os mesmos. Para voltar, rode `make up`. Fica no ar um modo por vez.

Para o botão do Google funcionar, faça isto uma vez:

1. No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), abra **APIs e serviços > Credenciais** e o ID do cliente OAuth do app. Se não houver, crie um do tipo **Aplicativo da Web**.
2. Em **URIs de redirecionamento autorizados**, cadastre exatamente `http://localhost:5000/api/auth/callback/google`.
3. No `apps/api/.env`, preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` com o ID e a chave secreta desse cliente.
4. Rode `make up-localhost` de novo.

No celular Android, com a depuração USB ligada, rode os comandos abaixo e abra http://localhost:8080 nele:

```sh
adb reverse tcp:8080 tcp:8080
adb reverse tcp:5000 tcp:5000
```

### Testar sem internet

A versão de produção já abre a partida e aceita lances sem internet. O `make up` roda a de desenvolvimento, que não tem esse modo. Para testá-lo no seu computador:

```sh
make up OFFLINE_SHELL=on
```

Também vale no `make up-localhost OFFLINE_SHELL=on`, para testar no celular por cabo.

O web sobe com a versão de produção: a primeira vez demora mais e o app não atualiza sozinho. Mudou o código, rode `make restart`. Para voltar ao normal, rode `make up` e recarregue a página.

Para testar, abra uma partida com internet e espere os times aparecerem. Depois tire o app do ar com `docker stop meujogo-nginx-1` e, para religar, rode `docker start meujogo-nginx-1`. Os dois comandos valem no `make up` e no `make up-localhost`: o web e a API saem pelo mesmo contêiner, também para o celular por cabo.

### Se algo der errado

- **Porta ocupada.** O `make up` diz quem usa a porta e mostra o comando para trocar, como `make up HTTP_PORT=8088`. O endereço passa a ser http://meujogo.localhost:8088. O Google só funciona com a API na porta 5000.
- **Dependência nova ou `git pull`.** Rode `make up` de novo.
- **Mudou o `apps/api/.env`.** Rode `make up` de novo.
- **Valor faltando ou inválido.** O `make up` diz o nome da variável. Corrija no `apps/api/.env`. Um valor com `$` precisa de aspas simples: `CHAVE='abc$123'`.
- **O endereço não abre.** Veja com `make ps` se tudo está `healthy`, e o erro com `make logs`. Se só o `meujogo.localhost` não abre, use o Chrome ou o Firefox, ou rode `make up-localhost`.
- **O `.env` está em outra pasta.** Diga onde: `make up API_ENV_FILE=/caminho/para/.env`.

## Rodar sem Docker

O Docker entra só para o banco e os e-mails. Pare antes o app do Docker, com `make down`: os dois gravam nos mesmos arquivos.

O banco é o mesmo nos dois jeitos. As imagens, não: as enviadas com o app no Docker ficam guardadas nele e não aparecem sem Docker. Para trazê-las, rode isto antes do `make down`:

```sh
mkdir -p apps/api/uploads
docker compose --profile app cp api:/data/uploads/. apps/api/uploads
```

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
