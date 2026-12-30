export const VENUE_VESTS = Symbol("VenueVests")

export interface VenueRef {
  readonly groupId: string
  readonly venueId: string
}

export interface NewVest {
  readonly name: string
  readonly hex: string
}

/** Another color of the venue has the name, or no more colors fit. */
export type VestRefusal = "name_taken" | "vest_set_full"

/** `kept` means that the venue already had the color. */
export type VestAddition = "added" | "kept" | VestRefusal

/** Call it in the transaction of whoever needs the color. */
export interface VenueVests {
  /**
   * Holds the venues of the group until the transaction ends. Whoever also locks
   * sessions calls it before them: venues are always locked before sessions.
   */
  lock(groupId: string): Promise<void>
  /** Keeps the color as an extra. */
  addExtra(venue: VenueRef, vest: NewVest): Promise<VestAddition>
}
