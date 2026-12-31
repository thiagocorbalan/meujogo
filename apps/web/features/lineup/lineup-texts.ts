import type { GoalkeeperSlot } from "@meujogo/shared"

export const enteredText = (entered: string, left: string) => `${entered} entrou no lugar de ${left}.`

/** For who was changing the goalkeeper, instead of the way to where they already are. */
export const GOALKEEPER_CHANGED_TEXT = "O goleiro mudou. Confira e escolha de novo."

export const injuredText = (name: string) => `${name} se machucou.`

/** `goalName` as `goalNameOf` gives it. */
export const inGoalText = (name: string, goalName: string) => `${name} no gol do ${goalName}`

/** "lado A", or the name of the team. */
export function goalNameOf(slot: GoalkeeperSlot, teams: readonly { id: string; name: string }[]): string {
  if ("side" in slot) return `lado ${slot.side.toUpperCase()}`
  return teams.find(({ id }) => id === slot.teamId)?.name ?? "time"
}
