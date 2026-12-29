const NEAR_LOWEST_COST = 1.05
// Ties can be countless: past this many, more options add no visible variety.
const MAX_DIVISIONS = 256

export interface Division {
  readonly cost: number
  /** The team of each player, by position in the list of players. */
  readonly teamOf: readonly number[]
}

/**
 * The distinct divisions seen whose cost is close to the lowest one. The
 * avoided division counts for that lowest cost but is never one of them: when
 * nothing else is close to it, the cheapest of the others stay.
 */
export class NearDivisions {
  readonly #rounding: number
  readonly #avoidedKey: string | undefined
  readonly #byKey = new Map<string, Division>()
  #lowest: number
  #lowestAllowed = Number.POSITIVE_INFINITY

  constructor(rounding: number, avoided?: Division) {
    this.#rounding = rounding
    this.#avoidedKey = avoided && inOrderOfAppearance(avoided.teamOf).join()
    this.#lowest = avoided?.cost ?? Number.POSITIVE_INFINITY
  }

  accepts(cost: number): boolean {
    return (
      cost < this.#lowestAllowed ||
      (this.#byKey.size < MAX_DIVISIONS && cost <= this.#limit())
    )
  }

  /** Returns false for the avoided division. */
  add(cost: number, teamOf: readonly number[]): boolean {
    const canonical = inOrderOfAppearance(teamOf)
    const key = canonical.join()
    if (key === this.#avoidedKey) return false
    if (cost < this.#lowestAllowed) {
      this.#lowestAllowed = cost
      this.#lowest = Math.min(this.#lowest, cost)
      const limit = this.#limit()
      for (const [nearKey, division] of this.#byKey) {
        if (division.cost > limit) this.#byKey.delete(nearKey)
      }
    }
    if (this.#byKey.size < MAX_DIVISIONS && !this.#byKey.has(key)) {
      this.#byKey.set(key, { cost, teamOf: canonical })
    }
    return true
  }

  divisions(): (readonly number[])[] {
    return [...this.#byKey.values()].map(({ teamOf }) => teamOf)
  }

  // It only ever drops, so a division left out never becomes close later.
  #limit(): number {
    return (
      Math.max(this.#lowest * NEAR_LOWEST_COST, this.#lowestAllowed) +
      this.#rounding
    )
  }
}

/** Renumbers the teams, so the same division in another team order is equal. */
function inOrderOfAppearance(teamOf: readonly number[]): number[] {
  const renumbered = new Map<number, number>()
  return teamOf.map((team) => {
    const known = renumbered.get(team)
    if (known !== undefined) return known
    const next = renumbered.size
    renumbered.set(team, next)
    return next
  })
}
