import { useRouter } from "next/navigation"
import type { NextMatch } from "@meujogo/shared"
import { Hero, HeroAction, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { LiveBadge } from "@meujogo/ui/components/mj/live-badge"
import { Progress } from "@meujogo/ui/components/ui/progress"
import { Changeover } from "./changeover"
import { HeroNum } from "./hero-num"
import { matchupText, TIEBREAK_TEXT } from "./next-match-texts"
import { matchPath, nextMatchPath } from "./session-paths"
import type { TimedSession } from "./session-queries"
import { awaitsNextMatch, openMatchOf } from "./session-status"

const MINUTE_MS = 60_000

type ProgressHeroProps = {
  slug: string
  session: TimedSession
  /** Missing until it is known. */
  suggestion?: NextMatch["suggestion"]
  isOperator: boolean
}

/** How far the night is, and the way to its match or, for who runs the game, to the next one. */
export function ProgressHero({ slug, session, suggestion, isOperator }: ProgressHeroProps) {
  const router = useRouter()
  const { id, matches, plannedMatches, config, changeover } = session
  const match = openMatchOf(session)
  const playedCount = matches.filter(({ status }) => status === "finished").length

  return (
    <Hero
      pattern="rhythm"
      action={
        match ? (
          <HeroAction onClick={() => router.push(matchPath(slug, id, match.id))}>Ver ao vivo</HeroAction>
        ) : isOperator && awaitsNextMatch(session) ? (
          <HeroAction onClick={() => router.push(nextMatchPath(slug, id))}>
            Preparar a partida {matches.length + 1}
          </HeroAction>
        ) : undefined
      }
    >
      <HeroNumber
        value={
          <>
            {playedCount} <span className="font-body text-xl font-semibold">de</span> {plannedMatches}
          </>
        }
        label="partidas jogadas"
      />
      <Progress
        aria-label="Partidas jogadas"
        value={Math.min(playedCount, plannedMatches)}
        max={plannedMatches}
        className="**:data-[slot=progress-indicator]:bg-white **:data-[slot=progress-track]:bg-white/30"
      />
      {match ? (
        <div className="flex min-h-7 items-center justify-between gap-3">
          <p className="text-sm font-medium">
            {match.status === "awaiting_tiebreak" ? (
              TIEBREAK_TEXT
            ) : (
              <>
                Partida <HeroNum>{match.number}</HeroNum> em andamento
              </>
            )}
          </p>
          {match.status === "in_progress" ? <LiveBadge /> : null}
        </div>
      ) : null}
      {suggestion ? <p className="text-sm font-medium wrap-anywhere">Próxima: {matchupText(suggestion)}</p> : null}
      {changeover ? (
        <Changeover
          answer={changeover}
          endsAtMs={Date.parse(changeover.lastFinishedAt) + config.changeoverMin * MINUTE_MS}
        />
      ) : null}
    </Hero>
  )
}
