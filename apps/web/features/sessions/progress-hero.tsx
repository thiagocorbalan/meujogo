import { useRouter } from "next/navigation"
import { Hero, HeroAction, HeroNumber } from "@meujogo/ui/components/mj/hero"
import { LiveBadge } from "@meujogo/ui/components/mj/live-badge"
import { Progress } from "@meujogo/ui/components/ui/progress"
import { Changeover } from "./changeover"
import { HeroNum } from "./hero-num"
import { matchPath } from "./session-paths"
import type { TimedSession } from "./session-queries"
import { openMatchOf } from "./session-status"

/** How far the night is, and the way to its match. */
export function ProgressHero({ slug, session }: { slug: string; session: TimedSession }) {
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
            Partida <HeroNum>{match.number}</HeroNum> em andamento
          </p>
          {match.status === "in_progress" ? <LiveBadge /> : null}
        </div>
      ) : null}
      {changeover ? <Changeover changeover={changeover} minutes={config.changeoverMin} /> : null}
    </Hero>
  )
}
