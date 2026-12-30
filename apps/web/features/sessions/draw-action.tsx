import { Icon } from "@meujogo/ui/components/icon"
import { HeroAction } from "@meujogo/ui/components/mj/hero"
import { iconPath } from "@meujogo/ui/icons"

type DrawActionProps = {
  /** How many players a draw still needs. */
  missing: number
  onDraw: () => void
}

/** Leads to the draw, or says how many are missing for one. */
export function DrawAction({ missing, onDraw }: DrawActionProps) {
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
