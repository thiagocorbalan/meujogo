export type GoalkeeperMode = "fixed" | "per_team" | "none"

export type FieldSide = "a" | "b"

/** A side in `fixed`, a team in `per_team`. */
export type GoalkeeperSlot =
  { readonly side: FieldSide } | { readonly teamId: string }

export type SessionPlayer =
  | {
      readonly id: string
      /** `off_field` for who is of a team that plays and is out of the match. */
      readonly situation: "on_field" | "off_field"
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

/** Who leaves the goal of a match being played, and can go to the line of the own team. */
export interface FreedGoalkeeper {
  readonly playerId: string
  /** The line has a place for them, even when nobody leaves it for the goal. */
  readonly isTeamShort: boolean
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
