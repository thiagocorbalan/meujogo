import type { Newcomer, PlayerPosition } from "./claimable-player.js"

export type JoinChoice =
  | { readonly kind: "existing"; readonly playerId: string }
  | { readonly kind: "new"; readonly position: PlayerPosition }

/** The choice as a request keeps it until the answer. */
export type RequestedChoice =
  | { readonly kind: "existing"; readonly playerId: string }
  | ({ readonly kind: "new" } & Newcomer)

export function toRequestedChoice(
  choice: JoinChoice,
  name: string
): RequestedChoice {
  return choice.kind === "new" ? { ...choice, name } : choice
}
