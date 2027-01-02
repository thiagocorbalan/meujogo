import * as React from "react"
import { PhotoFrame } from "@meujogo/ui/components/mj/photo-frame"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Vest } from "@meujogo/ui/components/mj/vest"
import { Card, CardContent } from "@meujogo/ui/components/ui/card"
import { championPhotoAlt } from "@meujogo/ui/lib/champion-photo-alt"
import { cn } from "@meujogo/ui/lib/utils"

const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" })

type ChampionTeam = {
  id: string
  name: string
  hex: string
  players: readonly { id: string; name: string; initials: string; photo?: string }[]
}

type ChampionCardProps = Omit<React.ComponentProps<typeof Card>, "children"> & {
  /** "10/11" */
  date: string
  /** More than one when they tie in everything. */
  teams: readonly ChampionTeam[]
  photo: string | null
  /** When `photo` was last read. */
  readAt?: number
}

/** Who won a session, in the gallery. Without a photo, the vests take its place. */
function ChampionCard({ date, teams, photo, readAt, className, ...props }: ChampionCardProps) {
  const titleId = React.useId()
  const names = LIST.format(teams.map(({ name }) => name))
  const count = new Set(teams.flatMap(({ players }) => players.map(({ id }) => id))).size
  const isShared = teams.length > 1

  return (
    <Card role="article" aria-labelledby={titleId} className={cn("gap-3 pt-0", className)} {...props}>
      <PhotoFrame
        source={photo}
        readAt={readAt}
        alt={championPhotoAlt(teams, date)}
        fit="cover"
        className="rounded-none"
        fallback={<Vests teams={teams} />}
      />
      <CardContent className="flex flex-col gap-3">
        <div>
          <div className="flex items-start gap-2">
            {isShared ? null : teams.map(({ id, hex }) => <Vest key={id} hex={hex} size="lg" className="mt-px" />)}
            <h2 id={titleId} className="min-w-0 font-display text-base leading-snug font-semibold wrap-anywhere text-ink">
              {date} · {names}
            </h2>
          </div>
          {count > 0 ? (
            <p className="text-sm font-medium text-muted-foreground">
              {count} {count === 1 ? "campeão" : "campeões"}
            </p>
          ) : null}
        </div>
        {isShared ? (
          <ul className="flex flex-col gap-4">
            {teams.map((team) => (
              <li key={team.id} className="flex flex-col gap-2">
                <p className="flex items-center gap-2 font-semibold text-foreground">
                  <Vest hex={team.hex} />
                  <span className="min-w-0 wrap-anywhere">{team.name}</span>
                </p>
                <Players players={team.players} />
              </li>
            ))}
          </ul>
        ) : (
          teams.map(({ id, players }) => <Players key={id} players={players} />)
        )}
      </CardContent>
    </Card>
  )
}

function Vests({ teams }: Pick<ChampionCardProps, "teams">) {
  return (
    <div data-slot="champion-vests" className="flex aspect-4/3 w-full items-center justify-center gap-8 bg-tint-6">
      {teams.map(({ id, hex }) => (
        <Vest key={id} hex={hex} className={teams.length > 1 ? "size-24" : "size-36"} />
      ))}
    </div>
  )
}

function Players({ players }: Pick<ChampionTeam, "players">) {
  if (players.length === 0) return null
  return (
    <div className="flex flex-col gap-2">
      <div aria-hidden="true" className="flex flex-wrap gap-1.5">
        {players.map(({ id, initials, photo }) => (
          <PlayerAvatar key={id} size={32} initials={initials} photo={photo} />
        ))}
      </div>
      <p className="text-sm leading-snug wrap-anywhere text-foreground">{LIST.format(players.map(({ name }) => name))}</p>
    </div>
  )
}

export { ChampionCard }
export type { ChampionCardProps }
