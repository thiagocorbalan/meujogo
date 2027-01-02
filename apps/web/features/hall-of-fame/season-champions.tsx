import { useId } from "react"
import type { TitleWinner } from "@meujogo/shared"
import { Emblem } from "@meujogo/ui/components/mj/emblem"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { playerRowOf } from "../sessions/player-row-of"

export function SeasonChampions({ champions }: { champions: readonly TitleWinner[] }) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className="flex items-center gap-4 rounded-xl bg-surface p-4">
      <Emblem title="season_champion" value={champions[0]?.value ?? 1} label="" className="w-20 shrink-0" />
      <div className="flex min-w-0 flex-col gap-3">
        <h2 id={titleId} className="font-display text-base leading-snug font-semibold text-ink">
          {champions.length === 1 ? "Campeão da temporada" : "Campeões da temporada"}
        </h2>
        <ul className="flex flex-col gap-2">
          {champions.map(({ player }) => {
            const { name, initials, photo } = playerRowOf(player)
            return (
              <li key={player.id} className="flex items-center gap-3">
                <PlayerAvatar initials={initials} photo={photo} />
                <span className="min-w-0 text-base font-bold wrap-anywhere">{name}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
