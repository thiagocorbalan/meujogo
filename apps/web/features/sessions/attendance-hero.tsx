import type { ReactNode } from "react"
import type { AttendanceCounter } from "@meujogo/shared"
import { Hero, HeroNumber, HeroPill } from "@meujogo/ui/components/mj/hero"

type AttendanceHeroProps = {
  counter: AttendanceCounter
  /** Without it, the hero does not say who is missing. */
  isOpen: boolean
  /** The answer of the reader. */
  children?: ReactNode
}

export function AttendanceHero({ counter, isOpen, children }: AttendanceHeroProps) {
  const { outfieldConfirmed, teamCount, missingForNextTeam, goalkeepersConfirmed, goalkeeperLimit } = counter
  const teams = teamCount > 0 ? <Teams count={teamCount} /> : null
  const missing = isOpen && missingForNextTeam !== null ? <Missing count={missingForNextTeam} hasTeams={teamCount > 0} /> : null

  return (
    <Hero>
      <div>
        <HeroNumber
          value={outfieldConfirmed}
          label={outfieldConfirmed === 1 ? "de linha confirmado" : "de linha confirmados"}
        />
        {teams || missing ? (
          <p className="mt-1 text-sm text-white/80">
            {teams}
            {teams && missing ? " · " : null}
            {missing}
          </p>
        ) : null}
      </div>
      {goalkeeperLimit === null ? null : (
        <div className="flex">
          <HeroPill>
            Goleiros{" "}
            <Num>
              {goalkeepersConfirmed}/{goalkeeperLimit}
            </Num>
          </HeroPill>
        </div>
      )}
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

function Num({ children }: { children: ReactNode }) {
  return <span className="font-num text-base leading-none font-bold">{children}</span>
}
