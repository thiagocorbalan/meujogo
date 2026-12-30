export type GoalkeeperMode = "fixed" | "per_team" | "none"

export type FieldSide = "a" | "b"

/** A side in `fixed`, a team in `per_team`. */
export type GoalkeeperSlot =
  | { readonly side: FieldSide }
  | { readonly teamId: string }
