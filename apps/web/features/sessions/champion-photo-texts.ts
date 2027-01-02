import type { TeamIdentity } from "@meujogo/shared"
import { listText } from "./closing-texts"
import { shortDay } from "./game-clock"

/** "Foto do campeão: Time Vermelho, 10/11" */
export function championPhotoAlt(champions: readonly TeamIdentity[], startsAt: string): string {
  return `Foto do campeão: ${listText(champions.map(({ name }) => name))}, ${shortDay(startsAt)}`
}
