import { Fragment, type ReactNode } from "react"
import type { AttendanceCounter, AttendancePlayer } from "@meujogo/shared"
import { Hero, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"

type AttendanceHeroProps = {
  counter: AttendanceCounter
  players: readonly AttendancePlayer[]
  /** Without it, the hero does not say who is missing. */
  isOpen: boolean
  /** The answer of the reader. */
  children?: ReactNode
}

export function AttendanceHero({ counter, players, isOpen, children }: AttendanceHeroProps) {
  const { outfieldConfirmed, teamCount, missingForNextTeam, goalkeepersConfirmed, goalkeeperLimit } = counter
  const confirmedCount = players.filter(({ status }) => status === "confirmed").length
  const queuedCount = players.filter(({ status }) => status === "queued").length
  const summary = [
    teamCount > 0 ? <Teams key="teams" count={teamCount} /> : null,
    isOpen && missingForNextTeam !== null ? (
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
            <Num>
              {goalkeepersConfirmed}/{goalkeeperLimit}
            </Num>
          </HeroPill>
        )}
        <HeroPill>
          Total <Num>{confirmedCount}</Num> de <Num>{players.length}</Num>
        </HeroPill>
      </div>
      {children}
    </Hero>
  )
}

function Teams({ count }: { count: number }) {
  return (
    <>
      <Num>{count}</Num> {count === 1 ? "time fechado" : "times fechados"}
    </>
  )
}

function Missing({ count, hasTeams }: { count: number; hasTeams: boolean }) {
  const [verb, team] = hasTeams
    ? [count === 1 ? "falta" : "faltam", "o próximo time"]
    : [count === 1 ? "Falta" : "Faltam", "o primeiro time"]
  return (
    <>
      {verb} <Num>{count}</Num> para {team}
    </>
  )
}

function Queued({ count }: { count: number }) {
  return (
    <span className="whitespace-nowrap">
      <Num>{count}</Num> na fila
    </span>
  )
}

function Num({ children }: { children: ReactNode }) {
  return <span className="font-num text-base leading-none font-bold">{children}</span>
}
