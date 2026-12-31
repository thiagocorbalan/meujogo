import { Icon } from "@meujogo/ui/components/icon"
import { ListRow } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { iconPath } from "@meujogo/ui/icons"
import { signed } from "@meujogo/ui/lib/signed"

type EloChangeRowProps = {
  name: string
  initials: string
  photo?: string
  before: number
  after: number
  delta: number
  /** A linha do próprio usuário. */
  self?: boolean
}

/** Quanto o ELO de um jogador mudou. A seta e o sinal dizem o lado, sem cor. */
function EloChangeRow({ name, initials, photo, before, after, delta, self }: EloChangeRowProps) {
  return (
    <ListRow
      height="tall"
      self={self}
      start={<PlayerAvatar initials={initials} photo={photo} />}
      title={name}
      meta={
        <>
          {self ? "Você · " : null}
          <span className="sr-only">{`De ${before} para ${after}`}</span>
          <span aria-hidden="true" className="font-num text-sm font-semibold">
            {before} → {after}
          </span>
        </>
      }
      end={
        <span className="flex items-center gap-1 font-num text-lg leading-none font-bold text-foreground">
          {delta === 0 ? null : (
            <Icon
              path={iconPath(delta > 0 ? "up" : "down")}
              title={delta > 0 ? "Subiu" : "Desceu"}
              className="size-4 text-muted-foreground"
            />
          )}
          {signed(delta)}
        </span>
      }
    />
  )
}

export { EloChangeRow }
export type { EloChangeRowProps }
