import { useRouter } from "next/navigation"
import { Hero, HeroAction, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"
import { courtName } from "../courts/court-names"
import { dayLabel, hourLabel } from "./game-clock"
import { HeroNum } from "./hero-num"
import { clockLabel, serverTimeNow, useTimeReading } from "./server-clock"
import { matchPath } from "./session-paths"
import type { TimedSession } from "./session-queries"
import { openMatchOf } from "./session-status"
import { WayThere } from "./when-and-where"

/** The game that started, and the way to its match. */
export function GameHero({ slug, session }: { slug: string; session: TimedSession }) {
  const router = useRouter()
  const { id, startsAt, venue, config, changeover } = session
  const match = openMatchOf(session)

  return (
    <Hero
      action={
        match ? (
          <HeroAction onClick={() => router.push(matchPath(slug, id, match.id))}>Ver ao vivo</HeroAction>
        ) : undefined
      }
    >
      <HeroNumber value={hourLabel(startsAt)} label={dayLabel(startsAt)} />
      <div className="flex flex-col items-start wrap-anywhere">
        <p className="text-base font-bold">{courtName(venue)}</p>
        {venue.address ? <p className="text-sm text-white/80">{venue.address}</p> : null}
        <WayThere venue={venue} className="mt-1 -mb-2" />
      </div>
      {match ? (
        <p className="text-sm font-medium">
          Partida <HeroNum>{match.number}</HeroNum> em andamento
        </p>
      ) : null}
      {changeover ? <Changeover changeover={changeover} minutes={config.changeoverMin} /> : null}
    </Hero>
  )
}

type ChangeoverProps = { changeover: NonNullable<TimedSession["changeover"]>; minutes: number }

/** Only tells the time: the next match can start before or after it. */
function Changeover({ changeover, minutes }: ChangeoverProps) {
  const remaining = useTimeReading(() => {
    const elapsedMs = serverTimeNow(changeover) - Date.parse(changeover.lastFinishedAt)
    return Math.max(0, minutes * 60 - Math.floor(elapsedMs / 1000))
  })
  if (remaining === 0) return null
  return (
    <HeroPill className="self-start">
      Troca <HeroNum>{clockLabel(remaining)}</HeroNum>
    </HeroPill>
  )
}
