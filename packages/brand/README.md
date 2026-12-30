# @meujogo/brand

Arquivos finais da marca usados pela interface: logo (`logo/`), padrões gráficos (`padroes/`) e emblemas de destaque em WebP (`emblemas/`).

São cópias. A fonte e os geradores ficam no hub da marca (`~/Documents/Clientes/MeuJogo/marca/`); quando um arquivo muda lá, ele é copiado de novo para cá. Nada aqui se edita à mão.

O logo é o escudo com o jogador correndo, em dois desenhos: `logo/meujogo-escudo.svg`, completo, acima de 48 px de altura, e `logo/meujogo-escudo-pequeno.svg`, sem o nome, até 48 px. Os dois e os ícones do app saem de `marca/logo/meu_jogo_logo_runner_final/web/gerar.py`, no hub.

Nas telas, use o `BrandMark` de `@meujogo/ui`, com `variant="primary"` ou `variant="symbol"`.

```ts
import escudo from "@meujogo/brand/logo/meujogo-escudo.svg?url"
```
