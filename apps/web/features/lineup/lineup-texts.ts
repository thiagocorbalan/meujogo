import type { FieldSide, GoalkeeperSlot } from "@meujogo/shared"

export const SIDE_NAMES: Record<FieldSide, string> = { a: "esquerdo", b: "direito" }

export const enteredText = (entered: string, left: string) => `${entered} entrou no lugar de ${left}.`

/** For who was changing the goalkeeper, instead of the way to where they already are. */
export const GOALKEEPER_CHANGED_TEXT = "O goleiro mudou. Confira e escolha de novo."

export const injuredText = (name: string) => `${name} se machucou.`

/** `goalName` as `goalNameOf` gives it. */
export const inGoalText = (name: string, goalName: string) => `${name} no gol do ${goalName}`

/** "lado esquerdo", or the name of the team. */
export function goalNameOf(slot: GoalkeeperSlot, teams: readonly { id: string; name: string }[]): string {
  if ("side" in slot) return `lado ${SIDE_NAMES[slot.side]}`
  return teams.find(({ id }) => id === slot.teamId)?.name ?? "time"
}
