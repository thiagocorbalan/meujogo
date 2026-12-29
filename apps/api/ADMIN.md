# Admin sem tela

Comandos para virar superadmin, cadastrar o autenticador e testar as rotas `/admin/*`.

## Como o acesso funciona

| Pedido     | Exige                                                                                           | Sem isso                             |
| ---------- | ----------------------------------------------------------------------------------------------- | ------------------------------------ |
| Ler        | conta superadmin, autenticador cadastrado e código digitado há menos de 15 minutos nesta sessão | 404, igual a uma rota que não existe |
| Mudar algo | o mesmo, mais login de menos de 15 minutos                                                      | 401 `reauth_required`                |

Um login novo começa sem código. Quem entra de novo digita o código outra vez.

## 1. Preparar

Com o banco migrado e a API no ar, abra um terminal na raiz do repositório:

```sh
API=http://localhost:5000
WEB=http://localhost:8080
EMAIL=voce@example.com
COOKIES=$(mktemp)

post() {
  curl -sS -X POST "$API$1" -b "$COOKIES" -c "$COOKIES" \
    -H "Origin: $WEB" -H "Content-Type: application/json" -d "$2" \
    -w '\nHTTP %{http_code}\n'
}
```

Se o app subiu com `make up`, os endereços são `API=http://api.meujogo.localhost` e `WEB=http://meujogo.localhost`.

Troque o `EMAIL` pelo seu. O arquivo de `COOKIES` guarda a sua sessão: apague no fim.

## 2. Entrar

Na primeira vez, este passo cria a conta.

```sh
post /api/auth/email-otp/send-verification-otp "{\"email\":\"$EMAIL\",\"type\":\"sign-in\"}"
```

O código chega por e-mail. Em desenvolvimento, sem `RESEND_API_KEY`, ele aparece no Mailpit (http://localhost:8025) quando `SMTP_HOST` e `SMTP_PORT` estão preenchidas, ou no log da API quando estão vazias.

```sh
CODE=000000
post /api/auth/sign-in/email-otp "{\"email\":\"$EMAIL\",\"otp\":\"$CODE\"}"
```

O envio do código tem limite. Ao passar dele, a resposta é 429, e nenhum código novo sai:

| Limite                                 | Resposta                    | Espere     |
| -------------------------------------- | --------------------------- | ---------- |
| 3 envios por minuto, por IP            | `rate_limited`              | 1 minuto   |
| 5 envios a cada 10 minutos, por e-mail | `sign_in_code_rate_limited` | 10 minutos |

A espera conta do último envio aceito. Quem segue este roteiro sem pausa costuma bater no limite no passo 9 ou no 10.

## 3. Promover

A conta precisa existir, e só pode haver um superadmin. O comando lê a `DATABASE_URL` e usa a API já compilada.

```sh
corepack pnpm build --filter=@meujogo/api
corepack pnpm --filter @meujogo/api admin:promote "$EMAIL"
```

Se o app subiu com `make up`, o comando é um só: `make superadmin EMAIL="$EMAIL"`.

A promoção encerra todas as sessões da conta. Repita o passo 2 antes de seguir.

Se a API estiver no ar em modo de desenvolvimento, pule o `build`: ela já está compilada.

## 4. Cadastrar o autenticador

Faça isto até 15 minutos depois de entrar de novo. Passou disso, a resposta é `reauth_required`: repita o passo 2.

```sh
post /api/auth/two-factor/enable '{}' | grep -o 'secret=[A-Z2-7]*'
```

Se nada aparecer, rode sem o `grep` para ver o erro. O que vem depois de `secret=` é a chave. No aplicativo autenticador, escolha digitar a chave à mão, com o tipo "baseado em tempo". Não guarde a chave em outro lugar. Os códigos de reserva da resposta não funcionam aqui.

Confirme com o código que o aplicativo mostra:

```sh
CODE=000000
post /api/auth/two-factor/verify-totp "{\"code\":\"$CODE\"}"
```

## 5. Digitar o código

O mesmo comando vale para cada nova verificação: depois de 15 minutos ou de um login novo. Cada código serve uma vez só: um já usado responde "Código errado.", mesmo que o aplicativo ainda o mostre. Espere o próximo.

São 10 tentativas a cada 15 minutos. Acima disso, a resposta é 429 `totp_rate_limited`.

## 6. Chamar as rotas

```sh
curl -sS -b "$COOKIES" "$API/admin/ping" -w '\nHTTP %{http_code}\n'
post /admin/ping '{}'
```

Os dois respondem `{"ok":true}`. O `POST` grava uma linha no log de auditoria; o `GET`, não.

Para ver o 404, chame sem a sessão e compare com uma rota que não existe:

```sh
curl -sS "$API/admin/ping" -w '\nHTTP %{http_code}\n'
curl -sS "$API/admin/nao-existe" -w '\nHTTP %{http_code}\n'
```

## 7. Ler o log

Toda ação que muda algo grava quem, o quê, o alvo, o motivo, o IP e a hora. Só leitura: não há rota que altere ou apague.

```sh
curl -sS -b "$COOKIES" "$API/admin/audit" -w '\nHTTP %{http_code}\n'
curl -sS -b "$COOKIES" "$API/admin/audit?targetType=platform&targetId=ping&page=1" -w '\nHTTP %{http_code}\n'
```

São 50 linhas por página, da mais nova para a mais antiga. `hasMore` diz se há outra página. O `targetId` só vale junto do `targetType`; sem ele, ou com página inválida, a resposta é 400.

Para ver a trava, tente alterar o log no banco local:

```sh
docker compose exec db psql -U meujogo meujogo \
  -c "update admin_audit_log set action = 'x'" \
  -c "delete from admin_audit_log" \
  -c "truncate admin_audit_log"
```

Os três respondem `o log não pode ser alterado`, mesmo com a tabela vazia. Por causa do log, a conta que tem linha nele também não se apaga.

## 8. Feature flags

Uma flag liga um recurso para todos os grupos (o padrão) ou só para um (a exceção). A exceção vence o padrão. As mudanças pedem login de menos de 15 minutos.

```sh
flags() {
  curl -sS -X "$1" "$API/admin/flags$2" -b "$COOKIES" \
    -H "Origin: $WEB" -H "Content-Type: application/json" ${3:+-d "$3"} \
    -w '\nHTTP %{http_code}\n'
}
```

Crie a flag, que nasce desligada, e liste todas:

```sh
flags POST "" '{"key":"teste_flag","description":"Só para testar"}'
flags GET
```

A chave usa `snake_case`, com até 60 caracteres, e não muda mais. A descrição vai até 500. Repetir a chave dá 409 `flag_exists`. Nome de limite do plano, como `max_players`, dá 400.

### Escolher o grupo

O efeito aparece para um membro do grupo. Use outra conta, com um arquivo de cookies só dela: entrar com ela no `$COOKIES` trocaria a sua sessão de admin, e as rotas `/admin` dariam 404.

Peça o código do membro:

```sh
MEMBER_EMAIL=membro@example.com
MEMBER_COOKIES=$(mktemp)

member_post() {
  curl -sS -X POST "$API$1" -b "$MEMBER_COOKIES" -c "$MEMBER_COOKIES" \
    -H "Origin: $WEB" -H "Content-Type: application/json" -d "$2" \
    -w '\nHTTP %{http_code}\n'
}

member_post /api/auth/email-otp/send-verification-otp "{\"email\":\"$MEMBER_EMAIL\",\"type\":\"sign-in\"}"
```

Entre com ele e liste os grupos da conta:

```sh
CODE=000000
member_post /api/auth/sign-in/email-otp "{\"email\":\"$MEMBER_EMAIL\",\"otp\":\"$CODE\"}"
curl -sS -b "$MEMBER_COOKIES" "$API/groups"
```

A lista só traz os grupos de que a conta é membro. Se vier vazia (`{"groups":[]}`), dê um nome à conta e crie um grupo:

```sh
curl -sS -X PATCH "$API/me" -b "$MEMBER_COOKIES" \
  -H "Origin: $WEB" -H "Content-Type: application/json" -d '{"name":"Membro"}'
member_post /groups '{"name":"Racha de teste"}'
```

Copie o `id` e o `slug` do grupo:

```sh
GROUP_ID=cole-o-id
SLUG=cole-o-slug
```

### Ver o efeito

O membro recebe em `enabledFlags` só as chaves ligadas para o grupo dele. Rode depois de cada mudança abaixo:

```sh
curl -sS -b "$MEMBER_COOKIES" "$API/groups/$SLUG" | grep -o '"enabledFlags":[^]]*]'
```

### Ligar e desligar

| Mudança                      | Comando                                                        | `enabledFlags`   |
| ---------------------------- | -------------------------------------------------------------- | ---------------- |
| Ligar a exceção no grupo     | `flags PUT "/teste_flag/groups/$GROUP_ID" '{"enabled":true}'`  | `["teste_flag"]` |
| Ligar o padrão               | `flags PATCH "/teste_flag" '{"enabledByDefault":true}'`        | `["teste_flag"]` |
| Desligar a exceção no grupo  | `flags PUT "/teste_flag/groups/$GROUP_ID" '{"enabled":false}'` | `[]`             |
| Remover a exceção            | `flags DELETE "/teste_flag/groups/$GROUP_ID"`                  | `["teste_flag"]` |
| Remover a flag e as exceções | `flags DELETE "/teste_flag"`                                   | `[]`             |

Remover responde 204, sem corpo. Uma flag que o código ainda usa não sai: a resposta é 409 `flag_in_use`.

### Ver o log da flag

```sh
curl -sS -b "$COOKIES" "$API/admin/audit?targetType=feature_flag&targetId=teste_flag" -w '\nHTTP %{http_code}\n'
```

O log continua depois de a flag ser removida. Em `data`, `previous` é o valor anterior e `current`, o novo; `null` quer dizer que não havia ou deixou de haver valor. Na exceção, `groupId` diz o grupo.

## 9. Encurtar a janela

Para não esperar 15 minutos, ponha `ADMIN_ACCESS_WINDOW_SECONDS=30` no `apps/api/.env` e reinicie a API. O valor vai de 1 a 900 e vale para o código e para o login.

- Passados 30 segundos do código, `GET /admin/ping` volta a dar 404.
- Digite um código novo: o `GET` responde 200, e o `POST` dá `reauth_required`, porque o login também venceu.
- Entre de novo (passo 2) e digite o código (passo 5): os dois respondem 200.

Tire a linha depois.

## 10. Perdi o autenticador

Só pelo banco. Este SQL apaga o cadastro e encerra as sessões da conta:

```sql
begin;
delete from two_factor
  where user_id = (select id from "user" where email = 'voce@example.com');
update "user" set two_factor_enabled = false
  where email = 'voce@example.com';
delete from session
  where user_id = (select id from "user" where email = 'voce@example.com');
commit;
```

No banco local, rode dentro de `docker compose exec db psql -U meujogo meujogo`. Depois, repita os passos 2 e 4.

## 11. Desconfio que roubaram a sessão

Encerra todas as sessões da conta, inclusive a sua:

```sh
post /api/auth/revoke-sessions '{}'
```

O limite de 10 tentativas do código é da conta, não da sessão. Se ele já estourou, continua valendo depois disso e vence em até 15 minutos.

## No fim

```sh
rm -f "$COOKIES" "$MEMBER_COOKIES"
```
