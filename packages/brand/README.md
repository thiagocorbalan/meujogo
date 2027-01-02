# @meujogo/brand

Arquivos finais da marca usados pela interface: logo (`logo/`), padrões gráficos (`padroes/`) e emblemas de destaque em WebP (`emblemas/`).

São cópias. A fonte e os geradores ficam no hub da marca (`~/Documents/Clientes/MeuJogo/marca/`); quando um arquivo muda lá, ele é copiado de novo para cá. Nada aqui se edita à mão.

O logo em uso é o escudo colorido, em `logo/meujogo-escudo-{80,160,240,320,480}.webp` (o número é a altura em pixels). É provisório até o vetor. Os SVGs em `logo/` são do logo anterior.

As placas vazias dos títulos são `emblemas/placa-{ouro,rosa,ciano,temporada,lenda}-480.webp` (o número é a largura em pixels), recortadas pelo compositor da marca. Nas telas, elas entram pelo `TitleCard` e pelo `Emblem` de `@meujogo/ui`, com o número real. Os `emblema-*` e as `carta-*` têm o número desenhado e servem só de mostra.

Nas telas, use o `BrandMark` de `@meujogo/ui`, que escolhe o arquivo pela densidade da tela.

```ts
import escudo from "@meujogo/brand/logo/meujogo-escudo-160.webp?url"
```
