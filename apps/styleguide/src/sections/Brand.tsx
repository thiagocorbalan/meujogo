import { BrandMark } from "@meujogo/ui/components/mj/brand-mark"
import { Section, Block, Code, Never } from "./_shared"

const BACKGROUNDS: { name: string; bg: string; ink: string; border?: boolean }[] = [
  { name: "Branco", bg: "#FFFFFF", ink: "#2E0B57", border: true },
  { name: "Roxo", bg: "#2E0B57", ink: "#FFFFFF" },
  { name: "Ouro", bg: "#FFD700", ink: "#2E0B57" },
  { name: "Ciano", bg: "#22D3EE", ink: "#2E0B57" },
  { name: "Rosa", bg: "#FF3D8A", ink: "#2E0B57" },
]

export function Brand() {
  return (
    <Section
      id="brand"
      n="01 · Marca"
      title="Um escudo, com as cores dele."
      lead={
        <>
          O escudo colorido, com o jogador correndo, a bola e o nome. Até 48 px de altura entra a versão pequena, sem o nome e com menos faixas. As cores são as mesmas em qualquer fundo, e a marca entra sempre pelo <Code>BrandMark</Code>.
        </>
      }
    >
      <Block title="O escudo nos cinco fundos" note="O escudo não tem contorno claro: no roxo, quem segura a forma é o filete rosa e ciano.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {BACKGROUNDS.map((f) => (
            <figure
              key={f.name}
              className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-xl p-3"
              style={{ background: f.bg, color: f.ink, boxShadow: f.border ? "inset 0 0 0 1px var(--mj-line)" : undefined }}
            >
              <BrandMark className="h-20" />
              <figcaption className="font-num text-xs font-bold tracking-[0.12em] uppercase opacity-80">{f.name}</figcaption>
            </figure>
          ))}
        </div>
      </Block>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Block
          title="Tamanhos"
          note={
            <>
              O <Code>primary</Code> é o escudo completo, acima de 48 px de altura. O <Code>symbol</Code> é a versão pequena, até 48 px: sem o nome, filete mais grosso e jogador maior. Em 16 e 32 px, só o ícone da aba.
            </>
          }
        >
          <div className="flex flex-wrap items-end justify-center gap-8 rounded-xl border border-border bg-card p-6">
            <figure className="flex flex-col items-center gap-3">
              <BrandMark className="h-40" />
              <figcaption className="text-xs text-muted-foreground">Login · 160 px</figcaption>
            </figure>
            <figure className="flex flex-col items-center gap-3">
              <BrandMark className="h-20" />
              <figcaption className="text-xs text-muted-foreground">Tela vazia · 80 px</figcaption>
            </figure>
            <figure className="flex flex-col items-center gap-3">
              <BrandMark variant="symbol" className="h-12" />
              <figcaption className="text-xs text-muted-foreground">Topo · 48 px</figcaption>
            </figure>
          </div>
        </Block>
        <Block title="Área de proteção" note="O diâmetro da bola de cada lado. Nada entra nessa faixa: texto, borda, outro logo.">
          <div className="flex h-full min-h-48 items-center justify-center rounded-xl border border-border bg-card p-8">
            <div className="relative inline-block border border-dashed border-cyan p-3">
              <BrandMark className="block h-40" />
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-cyan px-2 font-num text-[11px] font-bold text-purple">Ø bola</span>
            </div>
          </div>
        </Block>
      </div>

      <Block title="Nunca">
        <ul className="grid gap-2 sm:grid-cols-2">
          <Never>Mudar as cores do escudo, passar para uma tinta só ou deixar transparente.</Never>
          <Never>Somar contorno, sombra ou gradiente ao desenho.</Never>
          <Never>Digitar “Meu Jogo” numa fonte. O nome é desenho.</Never>
          <Never>Redesenhar o escudo, tirar o jogador de dentro dele ou separar a bola.</Never>
          <Never>Usar o escudo completo em 48 px ou menos, a versão pequena acima disso, ou qualquer uma esticada ou cortada.</Never>
          <Never>Colocar a marca sobre as barras dos padrões. Ela mora no campo vazio.</Never>
        </ul>
      </Block>
    </Section>
  )
}
