import type { AttendanceCounter, Session } from "@meujogo/shared"
import { Icon } from "@meujogo/ui/components/icon"
import { HeroAction } from "@meujogo/ui/components/mj/hero"
import { iconPath } from "@meujogo/ui/icons"

type DrawActionProps = { counter: AttendanceCounter; session: Session; onDraw: () => void }

/** Leads to the draw, or says how many are missing for one. */
export function DrawAction({ counter, session, onDraw }: DrawActionProps) {
  const missing = missingForDraw(counter, session)

  return (
    <div className="flex">
      {missing > 0 ? (
        <HeroAction disabled>{missing === 1 ? "Falta 1 jogador" : `Faltam ${String(missing)} jogadores`}</HeroAction>
      ) : (
        <HeroAction onClick={onDraw}>
          <Icon path={iconPath("draw")} />
          Sortear times
        </HeroAction>
      )}
    </div>
  )
}

/** The counter says how many are missing for the next team, and a draw needs two. */
function missingForDraw({ teamCount, missingForNextTeam }: AttendanceCounter, { config }: Session): number {
  if (teamCount >= 2 || missingForNextTeam === null) return 0
  return missingForNextTeam + (1 - teamCount) * config.fieldPlayersPerTeam
}
