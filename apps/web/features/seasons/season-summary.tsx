import { useId } from "react"
import type { SeasonClosingPreview } from "@meujogo/shared"
import { Emblem } from "@meujogo/ui/components/mj/emblem"
import { Hero, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { ListRow, SectionTitle } from "@meujogo/ui/components/mj/list"
import { PlayerAvatar } from "@meujogo/ui/components/mj/player-avatar"
import { Stat, StatGroup } from "@meujogo/ui/components/mj/stat"
import { initialsOf } from "@meujogo/ui/lib/initials"
import { displayName } from "../players/player-names"
import { sessionsText } from "./season-texts"

const NAMES = new Intl.ListFormat("pt-BR", { type: "conjunction" })

/** What the season leaves, if it closes now. */
export function SeasonSummary({ champions, topScorers, sessions, matches, goals }: SeasonClosingPreview) {
  return (
    <>
      <ChampionsHero champions={champions} sessions={sessions} />
      <div className="rounded-xl bg-surface py-4">
        <StatGroup>
          <Stat value={sessions} label={sessions === 1 ? "sessão" : "sessões"} />
          <Stat value={matches} label={matches === 1 ? "partida" : "partidas"} />
          <Stat value={goals} label={goals === 1 ? "gol" : "gols"} />
        </StatGroup>
      </div>
      {topScorers.length > 0 ? <TopScorers scorers={topScorers} /> : null}
    </>
  )
}

function ChampionsHero({ champions, sessions }: Pick<SeasonClosingPreview, "champions" | "sessions">) {
  const titleId = useId()
  const [first] = champions
  if (!first) {
    return (
      <Hero pattern="rhythm">
        <div>
          <p className="font-display text-xl leading-tight font-semibold">Sem campeão nesta temporada.</p>
          <p className="mt-1 text-sm text-white/80">{sessionsText(sessions)}</p>
        </div>
      </Hero>
    )
  }
  return (
    <Hero pattern="rhythm" aria-labelledby={titleId}>
      <h2 id={titleId} className="text-sm font-semibold text-white/90">
        {champions.length === 1 ? "Campeão da temporada" : "Campeões da temporada"}
      </h2>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <HeroNumber
            value={<span className="text-gold">{first.points}</span>}
            label={first.points === 1 ? "ponto" : "pontos"}
          />
          <p className="mt-2 text-base font-semibold wrap-anywhere">
            {NAMES.format(champions.map(({ player }) => displayName(player)))} · {sessionsText(sessions)}
          </p>
        </div>
        <Emblem title="season_champion" value={first.position} label="" className="w-20 shrink-0" />
      </div>
    </Hero>
  )
}

function TopScorers({ scorers }: { scorers: SeasonClosingPreview["topScorers"] }) {
  const title = scorers.length === 1 ? "Artilheiro" : "Artilheiros"
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <SectionTitle title={title} />
      <ul className="overflow-hidden rounded-xl bg-surface">
        {scorers.map(({ player, goals }) => {
          const name = displayName(player)
          return (
            <ListRow
              key={player.id}
              height="auto"
              start={<PlayerAvatar initials={initialsOf(name)} photo={player.avatarUrl ?? undefined} />}
              title={name}
              end={
                <span className="font-num text-base font-semibold text-fg-2">
                  {goals} {goals === 1 ? "gol" : "gols"}
                </span>
              }
            />
          )
        })}
      </ul>
    </section>
  )
}
