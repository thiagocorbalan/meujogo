export type GoalkeeperMode = "fixed" | "per_team" | "none"

export type FieldSide = "a" | "b"

/** A side in `fixed`, a team in `per_team`. */
export type GoalkeeperSlot =
  { readonly side: FieldSide } | { readonly teamId: string }

/** The match in progress or the next one. Team A plays on side `a`. */
export interface FieldTeams {
  readonly teamAId: string
  readonly teamBId: string
}

export type SessionPlayer =
  | {
      readonly id: string
      readonly situation: "on_field"
      readonly teamId: string
    }
  | {
      readonly id: string
      readonly situation:
        "available_goalkeeper" | "waiting_team" | "queue" | "unavailable"
    }

export interface GoalkeeperRequest {
  readonly slot: GoalkeeperSlot
  readonly playerId: string
  /** Who takes the line when a field player goes to the goal. */
  readonly replacementId?: string | undefined
}

export interface GoalkeeperAssignment extends GoalkeeperRequest {
  /** A field player in the goal, for a single match. */
  readonly isImprovised: boolean
}

export type GoalkeeperRefusal =
  | "locked"
  | "unknown_slot"
  | "slot_taken"
  | "player_repeated"
  | "player_unavailable"
  | "replacement_required"
  | "replacement_unavailable"
  | "mode_has_no_goalkeeper"

export interface GoalkeeperRefused {
  readonly accepted: false
  readonly refusal: Exclude<GoalkeeperRefusal, "locked">
}
