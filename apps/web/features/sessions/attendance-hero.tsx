import { Fragment, type ReactNode } from "react"
import type { AttendanceCounter, AttendancePlayer, Session } from "@meujogo/shared"
import { Hero, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"
import { HeroNum } from "./hero-num"
import { isOpen } from "./session-status"

type AttendanceHeroProps = {
  counter: AttendanceCounter
  players: readonly AttendancePlayer[]
  session: Session
  /** What the reader does here: the answer or the draw. */
  children?: ReactNode
}

export function AttendanceHero({ counter, players, session, children }: AttendanceHeroProps) {
  const { outfieldConfirmed, teamCount, missingForNextTeam, goalkeepersConfirmed, goalkeeperLimit } = counter
  const isDrawn = session.teams.length > 0
  const confirmedCount = players.filter(({ status }) => status === "confirmed").length
  const queuedCount = players.filter(({ status }) => status === "queued").length
  const summary = [
    teamCount > 0 ? <Teams key="teams" count={teamCount} isDrawn={isDrawn} /> : null,
    isOpen(session.status) && !isDrawn && missingForNextTeam !== null ? (
      <Missing key="missing" count={missingForNextTeam} hasTeams={teamCount > 0} />
    ) : null,
    queuedCount > 0 ? <Queued key="queued" count={queuedCount} /> : null,
  ].filter((part) => part !== null)

  return (
    <Hero>
      <div>
        <HeroNumber
          value={outfieldConfirmed}
          label={outfieldConfirmed === 1 ? "de linha confirmado" : "de linha confirmados"}
        />
        {summary.length > 0 ? (
          <p className="mt-1 text-sm text-white/80">
            {summary.map((part, index) => (
              <Fragment key={part.key}>
                {index > 0 ? " · " : null}
                {part}
              </Fragment>
            ))}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {goalkeeperLimit === null ? null : (
          <HeroPill>
            Goleiros{" "}
            <HeroNum>
              {goalkeepersConfirmed}/{goalkeeperLimit}
            </HeroNum>
          </HeroPill>
        )}
        <HeroPill>
          Total <HeroNum>{confirmedCount}</HeroNum> de <HeroNum>{players.length}</HeroNum>
        </HeroPill>
      </div>
      {children}
    </Hero>
  )
}

/** Somebody can have left a team of the draw, which is then not closed any more. */
function Teams({ count, isDrawn }: { count: number; isDrawn: boolean }) {
  const [one, many] = isDrawn ? ["time sorteado", "times sorteados"] : ["time fechado", "times fechados"]
  return (
    <>
      <HeroNum>{count}</HeroNum> {count === 1 ? one : many}
    </>
  )
}

function Missing({ count, hasTeams }: { count: number; hasTeams: boolean }) {
  const [verb, team] = hasTeams
    ? [count === 1 ? "falta" : "faltam", "o próximo time"]
    : [count === 1 ? "Falta" : "Faltam", "o primeiro time"]
  return (
    <>
      {verb} <HeroNum>{count}</HeroNum> para {team}
    </>
  )
}

function Queued({ count }: { count: number }) {
  return (
    <span className="whitespace-nowrap">
      <HeroNum>{count}</HeroNum> na fila
    </span>
  )
}
