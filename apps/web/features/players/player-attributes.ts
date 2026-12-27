import type { PlayerWithAttributes } from "@meujogo/shared"
import type { AttributeValues } from "@meujogo/ui/components/mj/attribute-rating"
import { displayName } from "./player-names"

export function attributesOf({ skill, fieldPosition, pace }: AttributeValues): AttributeValues {
  return { skill, fieldPosition, pace }
}

const { compare } = new Intl.Collator("pt-BR")

/** The order of the API: who is not rated first, then by the name on the list. */
export function compareForRating(one: PlayerWithAttributes, other: PlayerWithAttributes): number {
  const byRated = Number(one.attributesRatedAt !== null) - Number(other.attributesRatedAt !== null)
  return byRated || compare(displayName(one), displayName(other)) || compare(one.id, other.id)
}
