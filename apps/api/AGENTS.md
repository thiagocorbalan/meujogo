# API: arquitetura em camadas

Cada domínio da API (`auth`, `groups`, `players`, `sessions`...) é um módulo em `src/modules/<domínio>/`, com quatro camadas e **dependência apontando para dentro**: `presentation` e `infrastructure` dependem de `application`, que depende de `domain`. O `domain` não depende de nada.

```mermaid
flowchart LR
  presentation["presentation<br/>controller, guard, filter"] --> application["application<br/>casos de uso + ports"]
  infrastructure["infrastructure<br/>adapters: Better Auth, Drizzle, Resend"] -. implementa .-> application
  application --> domain["domain<br/>entidades, value objects, erros"]
  infrastructure --> domain
```

## Camadas

| Pasta | Guarda | Pode importar |
|---|---|---|
| `domain/` | Entidades, value objects e erros de domínio, em TypeScript puro | só o próprio `domain` |
| `application/` | Um caso de uso por arquivo (`get-current-user.ts`) e, em `application/ports/`, as interfaces que ele precisa | `domain` |
| `infrastructure/` | Adapters de saída que implementam os ports, mais a config das libs | `application`, `domain`, libs, `src/db` |
| `presentation/` | Adapters de entrada: controller, guard, decorator e o filtro de erros | `application`, `domain`, `@nestjs/*`, `@meujogo/shared`, o compartilhado de `src/` |
| `<domínio>.module.ts` | **Composition root:** liga cada port ao adapter por token de injeção | todas |

- **Ports** levam o nome do que o caso de uso precisa (`SessionReader`, `SignInCodeMailer`). **Adapters** levam a tecnologia na frente (`BetterAuthSessionReader`, `ResendSignInCodeMailer`). Um port com dois adapters (Resend e log) é escolhido na composition root, pelo ambiente.
- **Regra de negócio calculável** (sorteio, ELO, classificação) mora em `packages/engines`, como função pura. O caso de uso chama a engine. O domínio do módulo fica com o que é do agregado: invariantes, validação, estados.
- **Erros** são classes de domínio com um `code` estável em `snake_case`. O filtro da `presentation` é o único lugar que os traduz para HTTP `{ code, message }`, com a `message` em pt-BR.
- **Entrada e saída** de toda rota passam por um schema Zod de `@meujogo/shared`, na `presentation`. O caso de uso recebe dados já validados.
- **Fora dos módulos**, como infraestrutura compartilhada:
  - `src/db`: conexão e schema Drizzle;
  - `src/config`: ambiente;
  - `src/health`;
  - `src/http-error.ts`: tabela de status para `{ code, message }`;
  - `src/unexpected-error.filter.ts`: o 500 e as `HttpException` do Nest;
  - `src/configure-http.ts`: CORS, body parser e o handler HTTP que cada módulo expõe pela própria composition root.

A regra local `eslint-rules/layers.js` fiscaliza a dependência. Ela resolve o caminho de cada import e confere a camada de destino, e o `src/lint/layer-rule.test.ts` traz os casos. Import fora do permitido, ou para outro módulo, derruba o gate.

## Testes

- **Caso de uso:** com ports falsos, escritos à mão, instanciado com `new`, sem `Test.createTestingModule`.
- **Adapter:** isolado, com o cliente da lib falso.
- **Presentation:** guard e filtro com cada caso recusado. Controller com a resposta conferida contra o schema Zod.

## Clean code

- Funções curtas, num nível de abstração só. Nome que diz a intenção.
- Dois comportamentos viram duas funções ou dois adapters, nunca um parâmetro booleano.
- Erro é tipo de domínio, lançado e capturado pelo tipo.

## Referência

`src/modules/auth/` é o primeiro módulo neste formato. Copie a forma dele ao abrir um domínio novo.
