# API: arquitetura em camadas

Cada domínio da API (`auth`, `groups`, `players`, `sessions`...) é um módulo em `src/modules/<domínio>/`, com quatro camadas e **dependência apontando para dentro**: `presentation` e `infrastructure` dependem de `application`, que depende de `domain`. O `domain` só depende do `src/kernel`.

```mermaid
flowchart LR
  presentation["presentation<br/>controller"] --> application["application<br/>casos de uso + ports"]
  infrastructure["infrastructure<br/>adapters: Better Auth, Drizzle, Resend, SMTP"] -. implementa .-> application
  application --> domain["domain<br/>entidades, value objects, erros"]
  infrastructure --> domain
  domain --> kernel["src/kernel<br/>erros comuns, conta, portas compartilhadas"]
  presentation --> http["src/http<br/>guards, filtro, pipe, decorators"]
  http --> kernel
```

## Camadas

| Pasta                 | Guarda                                                                                                       | Pode importar                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `domain/`             | Entidades, value objects e erros de domínio, em TypeScript puro                                              | `domain` e `src/kernel`                                                                                                |
| `application/`        | Um caso de uso por arquivo (`get-current-user.ts`) e, em `application/ports/`, as interfaces que ele precisa | `domain`, `src/kernel`, `@meujogo/shared`, `@meujogo/engines`                                                          |
| `infrastructure/`     | Adapters de saída que implementam os ports, mais a config das libs                                           | `application`, `domain`, `src/kernel`, libs, `src/db`                                                                  |
| `presentation/`       | Adapters de entrada: controller e a tabela de respostas dos erros próprios                                   | `application`, `domain`, `@nestjs/*`, `@meujogo/shared`, `src/kernel`, `src/http` e o resto do compartilhado de `src/` |
| `<domínio>.module.ts` | **Composition root:** liga cada port ao adapter por token de injeção                                         | todas                                                                                                                  |

- **Ports** levam o nome do que o caso de uso precisa (`SessionReader`, `SignInCodeMailer`). **Adapters** levam a tecnologia na frente (`BetterAuthSessionReader`, `ResendEmailSender`). Um port com mais de um adapter (Resend, SMTP e log) é escolhido na composition root, pelo ambiente.
- **Regra de negócio calculável** (sorteio, ELO, classificação) mora em `packages/engines`, como função pura. O caso de uso chama a engine. O domínio do módulo fica com o que é do agregado: invariantes, validação, estados.
- **Erros** são classes de domínio com um `code` estável em `snake_case`. O `DomainErrorFilter`, em `src/http`, os traduz para HTTP `{ code, message, details? }`, com a `message` em pt-BR.
  - Os comuns (`UnauthenticatedError`, `ForbiddenError`, `NotFoundError`) moram em `src/kernel/domain-error.ts` e já têm resposta.
  - Erro próprio do módulo estende `DomainError` no `domain/` e ganha status e texto numa tabela `DomainErrorResponses` da `presentation` (molde: `auth-error-responses.ts`). O texto que muda com o caso é uma função dos `details`. Erro que é de um campo do pedido diz qual em `field`, e o filtro repete o texto em `details.fields`. Some essa tabela à do `DomainErrorFilter`, no `AppModule`. Sem isso, ele sai 400 com o texto genérico.
  - Se dois módulos usam o mesmo `code` com textos diferentes, o controller de um deles leva `@UseFilters(new DomainErrorFilter(<tabela>))` e a tabela dele não entra no `AppModule` (molde: `account.controller.ts`).
- **Entrada e saída** de toda rota passam por um schema Zod de `@meujogo/shared`, na `presentation`. O corpo entra por `@Body(new ZodValidationPipe(schema))`, de `src/http`, que responde 400 `validation_failed` com `details.fields`. O caso de uso recebe dados já validados.
- **Rota de grupo** leva `:slug` no caminho e `@RequireGroupRole("<papel mínimo>")`, de `src/http`, que confere sessão e papel. Ele e o `@RequireSenderWithGroupRole`, abaixo, são as únicas formas de proteger rota de grupo: não monte os guards à mão. O controller recebe `@CurrentGroup()`, e toda consulta filtra pelo `groupId` dele, nunca por um id vindo do pedido. O `:slug` pode ser um endereço antigo do grupo; o `slug` do `@CurrentGroup()` é sempre o atual.
- **Feature flag:** a chave que o código consulta entra em `FEATURE_FLAG_KEYS`, em `@meujogo/shared`. Não use uma flag para limite do plano.
  - Rota de grupo de um recurso com flag leva `@RequireFlag("<chave>")` **acima** do `@RequireGroupRole`, porque os decorators valem de baixo para cima. Desligada, responde o 404 de rota que não existe. Na ordem errada ou sem papel, responde 500 e não executa.
  - Fora da rota, receba `FeatureFlags<FeatureFlagKey>`, do kernel, pelo token `FEATURE_FLAGS`, e chame `isEnabled(chave, groupId)`. O grupo é lido uma vez por requisição. Só o módulo `flags` lê as tabelas.
  - Ao tirar o recurso da flag, tire a chave da lista. Só depois o painel deixa remover a flag.
- **Sessão:** rota sem grupo que pede login usa `@UseGuards(SessionGuard)` e recebe a conta por `@CurrentUser()`, os dois de `src/http`.
- **Conta que marcou:** rota que muda a partida ao vivo leva `@RequireSenderWithGroupRole("<papel mínimo>")` no lugar do `@RequireGroupRole`, porque o aparelho pode enviar o lance muito depois do toque. Ele compara o cabeçalho `X-Sender-Account` com a conta da sessão, antes de ler papel, grupo ou partida: outra conta é 409 `sender_changed`; ausente, vazio ou repetido é 400. O cabeçalho só recusa, nunca diz quem pede. O teste do `AppModule` falha se uma rota nova sob `sessions/:sessionId` não conferir nem entrar na lista das que ficam de fora.
- **Rota de admin** usa `@AdminController("<recurso>")`, de `src/http`, no lugar de `@Controller`. Ele junta o prefixo `/admin`, o `AdminGuard`, o limite de pedidos e o log de auditoria. É a única forma de abrir rota sob `/admin`. Quem não é superadmin com código recente recebe 404, e nenhuma resposta pode revelar que a rota existe. Endereço malformado sob `/admin` também dá 404, no `configure-http.ts`.
  - Rota que muda estado, ou seja, qualquer uma que não seja `GET`, leva também `@RequireRecentSignIn()` e `@AuditedAction({ action, target, reason })`. O teste do `AppModule` percorre as rotas registradas e falha se faltar algum. Sem a declaração, a rota responde 500 e não executa.
  - **Log:** o `AdminAuditInterceptor` roda o handler e grava a linha em `admin_audit_log` numa transação só. Falhou um dos dois, nada fica. `target` é um id fixo (`id`), o nome do parâmetro da rota (`param`) ou, no que a ação cria, o nome do campo da resposta com o id (`responseField`). Sem esse campo na resposta, a ação é desfeita e responde 500. `reason: "required"` lê o `reason` do corpo e recusa com 400 o que não tem nada visível; use `adminReasonRequestSchema` no schema do corpo.
  - O que mais for para `data` entra por `@CurrentAuditNotes()`: `notes.add({ ... })`, só com ids e valores escolhidos. Nunca o corpo do pedido, segredo, código, token, cookie, nome ou e-mail.
  - **Ler dado pessoal** (abrir um grupo ou uma conta) também grava linha: receba `@CurrentAuditAuthor()` e espere `audit.record(...)`, do token `ADMIN_AUDIT`, antes de devolver o dado.
  - Dentro da ação auditada, todo repositório que recebeu `DATABASE` entra na transação do pedido, e o `db.transaction` dele vira um savepoint. Por isso, espere cada chamada antes da seguinte, sem `Promise.all`, não responda por `@Res()` e deixe para depois da confirmação o que não se desfaz, como e-mail.
  - Os comandos para testar o admin sem tela estão no `ADMIN.md`.
- **Rotas do Better Auth:** plugin novo pode abrir rotas próprias. As que o app não usa entram em `CLOSED_PATHS`, no `create-auth.ts`.
- **Imagem enviada:** a rota usa `@ReceiveImage()` e `@UploadedImage()`, de `src/http`, e o caso de uso recebe o `ImageStore` do kernel pelo token `IMAGE_STORE`. O banco guarda só a chave; o endereço sai de `urlOf`.
  - **Imagem que só o grupo vê:** o caso de uso recebe o `PrivateImageStore`, do kernel, pelo token `PRIVATE_IMAGE_STORE`, que não tem endereço. Ela sai por uma rota com papel mínimo e `privateResponse`, com a chave lida do banco pelo grupo e pelo recurso. A chave nunca vai para resposta nem log. O diretório é outro, e `/uploads` não o alcança.
- **E-mail:** o caso de uso escreve o texto por um port próprio, e o adapter dele envia pelo `EmailSender` do kernel, no token `EMAIL_SENDER`. Só o módulo `email` conhece o Resend e o SMTP, que é só de desenvolvimento, para o Mailpit. Nenhum log leva endereço, nome ou conteúdo, menos o do adapter de log, que é só de desenvolvimento.
- **Resposta com segredo na URL ou no corpo:** o módulo aplica o middleware `privateResponse` aos controllers, para nada ser guardado nem indexado, nem nas recusas. Limite por conta é do `AccountThrottlerGuard`, depois do `SessionGuard`.
- **Entre módulos:** um módulo nunca importa outro. O que ele oferece aos demais é uma interface com token em `src/kernel`, ligada na composition root dele, que é `@Global()` e exporta só esse token (molde: `AUTHENTICATE_REQUEST`).
- **Jogos da sessão:** quem grava presença, fila ou time trava antes a sessão, pelo `SessionLock` ou, quando a mudança alcança mais de uma, pelo `OpenSessionsLock`, dentro do `SessionTransactionRunner`. A ordem é sempre sessões por id e depois jogador. Quem muda a situação do jogador no cadastro, faz dele goleiro ou apaga a conta avisa por `PLAYER_GAMES` ou `ACCOUNT_GAMES`, do kernel, na mesma transação e antes de gravar o jogador. Na exclusão de conta, o limite de espera e o erro são da transação da conta, que responde `account_busy`.
- **Partida:** todo comando trava a sessão, relê a partida e responde com ela inteira. O instante vem do `now` da composition root, lido depois da trava, e o tempo jogado vem de `playedSeconds`, da engine. O corpo do pedido traz só o que o aparelho contou, e a engine recusa o que não cabe no relógio do servidor.
- **Formato da noite:** as partidas planejadas e a duração da partida saem só de `planMatches` e `matchDurationOf`, do domínio, nunca direto da configuração. Quem apaga o preparo volta o formato para `short` com a conta refeita, na mesma escrita.
- **Lances da partida:** quem diz se um lance, uma pausa ou uma retomada vale, e o que faz, é `applyMatchCommand`, da engine, e o placar é sempre `scoreOf`, nunca gravado. O `:eventId` do endereço é o `clientEventId`, procurado só dentro da partida, da sessão e do grupo do endereço. Repetir o mesmo devolve a partida como está. O lance leva, com o `playedS`, os ids das pausas que o aparelho conhecia (`seenPauses`), e a engine grava o segundo em que a partida estava de verdade; id que a partida não tem é ignorado. Quem lê partida e lances sem trava lê os lances por último. O adapter só lê os tipos que o código conhece: tipo novo entra na lista e no schema de leitura dele.
  - **Pausa que chega atrasada:** o segundo gravado depois do começo dela só é corrigido quando ela termina, na retomada ou no `MatchCloser`, pela `withClock`, da engine, e gravado pelo `ClockWriter` na mesma transação. Até lá, ninguém grava o segundo corrigido, porque a retomada precisa do original. A leitura mostra o que sai de `withinPlayedTime`. Todo lance passa pelo `Moment`, da engine: ele grava um segundo em que autor, assistência e goleiro estavam juntos em campo, e a correção preserva essa ordem. Não é correção do admin: só o segundo muda, também no lance anulado.
  - As participações vão para as engines na ordem em que foram gravadas. Quem jogou pelos dois times no mesmo segundo conta pelo primeiro gravado.
- **Desfazer e corrigir lance:** lance nunca é apagado nem alterado. Ele é anulado (`voided_at`, `voided_by`), e a correção é um lance novo com `payload.replaces`. O que a pessoa pode desfazer é só `undoableEventIdOf`, do domínio, que conta os anulados e ignora as correções.
  - O que o admin muda nos lances passa pelo `MatchCorrector`: sessão em andamento, limite de lances, gravação, resultado e aviso. A regra do lance vem da engine. Partida que já acabou avisa `session` e `match`, porque o placar dela também decide quem fica.
  - Quem deixa uma partida `finished` usa o `MatchCloser`, que fecha pausa e participações e deixa cada gol com o último goleiro que o ocupou e ainda pode continuar, nunca com o improvisado. Sem nenhum, vale quem cedeu o gol antes da partida, pelo lance entre partidas da anterior.
  - Vitória da 1ª partida corrigida para empate antes da 2ª, com 3 times ou mais, volta a `awaiting_tiebreak`. Essa partida já foi fechada: ela não volta ao andamento nem passa de novo pelo `MatchCloser`. Quem diz se dá para voltar é só `canReopen`, do domínio.
  - A resposta diz só os ids dos lances anulados, nunca a conta de quem registrou ou anulou.
- **Quem está em campo:** só a engine decide quem entra e quem sai. O caso de uso monta o `Squad` do elenco (`squadOf`), manda o comando a `applyMatchCommand` e grava a diferença das participações com `participationChangesOf`.
  - Time, fila e lesão mudam só pelo `SquadLedger`, com a sessão travada e, só na lesão, também os jogos não começados (`SquadLock`). O tipo do lance decide a trava, que nunca é ampliada depois. O que ele mudou fica no `payload` do lance, e desfazer devolve tudo ou recusa com `not_last_event`. Se o motivo é só a vaga ocupada (na linha, no gol, no time ou no limite de goleiros), a recusa vem de `refusalOfTakenPlace`, da engine: `place_taken` na lesão, `not_last_event` nos outros lances. Esse registro nunca vai para a resposta.
  - Quem é do time em campo e saiu volta só por ele e só nesta partida (`team_on_field`, em `originOf`): o elenco não muda, a não ser por quem saiu machucado.
  - Troca só desta partida não mexe em time, fila nem presença. Enquanto há partida aberta, quem está em campo sem time não sai pela presença: `isOnField` recusa.
  - Entre partidas, a substituição só muda o time e não grava lance. A troca de goleiro grava na última partida encerrada, com `isBetweenMatches`, que não conta para placar, desfazer nem correção.
- **Encerrar a sessão:** a prévia e a gravação usam a mesma `resultOf`, que só chama as engines, e a mesma recusa, `requireClosable`. Sessão `closed` responde o que foi gravado e nunca é recalculada.
  - O `CloseSession` trava a sessão e depois, por id, quem jogou, e só então lê o ELO e os lances. É o único que muda `player.elo`.
  - O pedido traz a classificação que a prévia mostrou. Ela só é comparada com a recalculada, antes de gravar, e a diferença recusa com `standings_changed`. Sessão já `closed` não olha o que veio.
  - **Foto do campeão:** só sessão `closed` tem, e `requireClosed` recusa as outras. A troca grava o arquivo novo antes da transação e apaga o antigo só depois dela; se ela falhar, apaga o novo. O endereço, com a versão da foto, sai de `CHAMPION_PHOTO_URLS`, do kernel.
  - **Títulos da noite:** saem só de `nightTitles`, da engine, e são calculados a cada leitura. Nenhum é gravado.
  - Quem está sem avaliação só é lido para dono e admin. Para o moderador, o campo não existe na resposta.
- **Encerrar a temporada:** o `CloseSeason` trava `group_settings`, a temporada e as sessões não terminadas, por id, e só então lê o estado e a classificação. Quem marca jogo trava o mesmo `group_settings`. Nenhum caminho trava sessão e depois `group_settings`.
  - Quem aparece na lista e concorre aos títulos sai só de `isListed`, do domínio. Temporada encerrada lê o `season_snapshot`: as duas posições gravadas (sem e com convidados) valem como estão, sem olhar o tipo nem a situação atuais do jogador.
  - O Hall da Fama lê só sessão `closed`, com uma consulta por tipo de dado, nunca uma por sessão. Os campeões da temporada vêm do `season_snapshot`.
- **Avisos ao vivo:** todo caso de uso que grava em sessão, presença, times ou partida recebe `LiveUpdates`, do kernel, pelo token `LIVE_UPDATES`, e chama `publish` **depois** que o `run` dele volta, só se algo mudou. Repetição não publica. Se a mudança alcança mais de um jogo, publica um aviso por jogo.
  - Quem grava o que as telas do jogo mostram de um jogador (nome, apelido, foto, posição, tipo, situação) ou de uma quadra (nome, endereço, mapa, coletes) chama `playersChanged` ou `venueChanged` de `OpenGames`, do kernel, pelo token `OPEN_GAMES`, também depois da gravação e só se algo mudou. Uma chamada por gravação, mesmo em lote, avisa uma vez cada jogo não começado ou em andamento. Ela lê os jogos sem trava, só pelo `groupId` recebido.
  - Exceção: o `CloseSeason` muda a temporada das sessões e não publica, porque a resposta do jogo não traz a temporada.
  - Uma gravação não avisa duas vezes o mesmo jogo: `PLAYER_GAMES` só responde se algum jogo mudou, e quem chamou junta isso ao que mudou no jogador num `playersChanged` só.
  - Rota que publica e que quem é só jogador pode repetir leva `AccountThrottlerGuard`, porque cada aviso faz os aparelhos do grupo relerem o jogo. São 30 pedidos por minuto por conta na própria resposta de presença, em `PATCH players/me` e na foto, cada uma com a sua contagem.
  - O aviso diz só o que reler, nunca o dado: `session` (estado do jogo), `attendance` (respostas, fila e lesão), `teams` (times, coletes, goleiros e preparo) e `match` (cronômetro e lances, com `matchId`). Início e fim de partida são `session` e `match`.
  - Dentro da transação de outro módulo, o aviso espera a de fora confirmar, e some se ela falhar. Quem publica não trata isso, nem erro do canal.
  - O teste de cada gravação confere três casos: publica, não publica ao repetir e não publica quando a gravação falha (molde: `live-updates.module.test.ts`, em `sessions`).
  - Só o módulo `live` conhece o SSE. O canal relê login, vínculo e papel a cada 30 s, por `CONFIRM_AUTHENTICATION`, que não renova o login. Leitura feita sozinha pelo servidor usa esse token, nunca o `AUTHENTICATE_REQUEST`.
- **Exclusão de conta em jogo:** `ACCOUNT_GAMES.isPlaying` trava, de uma vez e por id, as sessões abertas dos grupos da conta. A conta que está num jogo em andamento não é excluída.
- **Quadra e sessão juntas:** as quadras do grupo são travadas antes das sessões. Quem precisa das duas chama `VenueVests.lock`, do kernel, antes do `SessionLock`, na mesma transação.
- **Fora dos módulos**, como infraestrutura compartilhada:
  - `src/kernel`: erros comuns, tipos e portas que mais de um módulo usa, em TypeScript puro. Só importa de si mesmo;
  - `src/http`: guards, decorators, o limite de pedidos e o log do admin, o `ZodValidationPipe`, o `UuidParamPipe` e o filtro de erros de domínio;
  - `src/db`: conexão, schema Drizzle, a transação que atravessa repositórios (`TRANSACTION_RUNNER`, do kernel), a leitura de tudo num momento só, sem trava (`READ_SNAPSHOT`, do kernel, sempre fora de uma transação), o que só acontece depois dela (`AFTER_COMMIT`) e a trava da conta com a contagem dos grupos dela (`account-ownership.ts`). Quem faz de uma conta a dona de um grupo trava a conta antes das linhas de membro, conta depois e decide por `canOwnAnotherGroup`, do kernel;
  - `src/config`: ambiente;
  - `src/health`;
  - `src/http-error.ts`: tabela de status para `{ code, message }`;
  - `src/unexpected-error.filter.ts`: o 500 e as `HttpException` do Nest;
  - `src/configure-http.ts`: CORS, body parser e o handler HTTP que cada módulo expõe pela própria composition root.

A regra local `eslint-rules/layers.js` fiscaliza a dependência. Ela resolve o caminho de cada import e confere a camada de destino, e o `src/lint/layer-rule.test.ts` traz os casos. Import fora do permitido, ou para outro módulo, derruba o gate. A composition root é livre.

## Testes

- **Caso de uso:** com ports falsos, escritos à mão, instanciado com `new`, sem `Test.createTestingModule`.
- **Adapter:** isolado, com o cliente da lib falso.
- **Guard e filtro:** cada caso recusado.
- **Presentation:** controller com a resposta conferida contra o schema Zod.
- **Nível:** cada comportamento é provado uma vez, no nível mais baixo que o alcança: função de domínio, caso de uso, adapter e, por último, o módulo com HTTP. O teste de módulo fica com o que só aparece ali: rota, guard, serialização e ligação entre as peças.
- **Bug:** uma regressão, nesse mesmo nível.
- **Tempo:** relógio falso ou `now` injetado; o teste nunca espera o relógio real.
- **Postgres de verdade:** só para trava, corrida, migração e transação que o banco falso não prova, num arquivo `*.postgres.test.ts` (molde: `seasons.postgres.test.ts`). Ele cria e apaga bancos próprios no servidor de `TEST_DATABASE_URL`, e sem a variável é pulado, também no CI. Rode com um contêiner descartável, fora das portas 5432 e 5433:
  ```sh
  docker run --rm -d --name api-test-pg -e POSTGRES_PASSWORD=test -p 127.0.0.1:55432:5432 postgres:16
  TEST_DATABASE_URL=postgres://postgres:test@127.0.0.1:55432/postgres corepack pnpm exec vitest run postgres.test
  docker stop api-test-pg
  ```
- **Arquivo:** acima de 30 testes, divida por assunto.
- **Auxiliares comuns:** ficam em `src/testing`, fora do build: `FakePool`, que registra cada consulta por conexão, e `adminProviders()`, com o que `@AdminController` pede além dos guards.

## Clean code

- Funções curtas, num nível de abstração só. Nome que diz a intenção.
- Dois comportamentos viram duas funções ou dois adapters, nunca um parâmetro booleano.
- Erro é tipo de domínio, lançado e capturado pelo tipo.

## Referência

`src/modules/auth/` é o primeiro módulo neste formato. Copie a forma dele ao abrir um domínio novo.
