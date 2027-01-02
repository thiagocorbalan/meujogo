import { Icon } from "@meujogo/ui/components/icon"
import { ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { iconPath } from "@meujogo/ui/icons"

type RankingRowProps = {
  name: string
  initials: string
  photo?: string
  /** Empatados repetem a posição. Sem ela, a lista não tem colocação. */
  position?: number
  /** Como "4 jogos · 2 vitórias". */
  meta?: string
  /** O número da lista; sem ele, a linha só tem os detalhes. */
  value?: number
  /** O que o número conta, para o leitor de tela: a seção já diz para quem vê. */
  unit?: string
  /** A linha do próprio usuário. */
  self?: boolean
}

/** Um jogador numa lista de números da noite, para dentro do `ListGroup`. A coroa do 1º lugar é o único ouro. */
function RankingRow({ name, initials, photo, position, meta, value, unit, self }: RankingRowProps) {
  const details = [self ? "Você" : null, meta].filter(Boolean).join(" · ")
  return (
    <ListRow
      height="auto"
      self={self}
      start={
        <span className="flex items-center gap-2">
          {position === undefined ? null : <Position value={position} />}
          <PlayerAvatar initials={initials} photo={photo} />
        </span>
      }
      title={name}
      meta={details || undefined}
      end={
        value === undefined ? undefined : (
          <span className="font-num text-2xl leading-none font-bold text-foreground">
            {value}
            {unit ? <span className="sr-only"> {unit}</span> : null}
          </span>
        )
      }
    />
  )
}

function Position({ value }: { value: number }) {
  return (
    <span className="flex w-9 items-center gap-1 font-num text-base font-semibold text-muted-foreground">
      {value}
      {value === 1 ? <Icon path={iconPath("champion")} title="1º lugar" className="size-4 text-gold" /> : null}
    </span>
  )
}

export { RankingRow }
export type { RankingRowProps }
