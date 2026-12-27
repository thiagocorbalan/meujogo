export type MemberStatus = "active" | "pending" | "declined"

/** The row of someone in a group, if any. */
export interface Participation {
  readonly memberId: string
  readonly status: MemberStatus
  readonly hasPlayer: boolean
}

export type Situation =
  | { readonly kind: "visitor" | "member" | "pending" }
  | { readonly kind: "member_without_player"; readonly memberId: string }

/** Who was declined starts over, as anyone else with the link. */
export function situationOf(participation: Participation | null): Situation {
  if (!participation || participation.status === "declined") {
    return { kind: "visitor" }
  }
  if (participation.status === "pending") return { kind: "pending" }
  if (participation.hasPlayer) return { kind: "member" }
  return {
    kind: "member_without_player",
    memberId: participation.memberId,
  }
}
