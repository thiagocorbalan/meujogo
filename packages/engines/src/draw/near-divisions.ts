const NEAR_LOWEST_COST = 1.05
// Ties can be countless: past this many, more options add no visible variety.
const MAX_DIVISIONS = 256

interface Division {
  readonly cost: number
  readonly teamOf: readonly number[]
}

/** The distinct divisions seen whose cost is close to the lowest one. */
export class NearDivisions {
  readonly #rounding: number
  readonly #byKey = new Map<string, Division>()
  #lowest = Number.POSITIVE_INFINITY

  constructor(rounding: number) {
    this.#rounding = rounding
  }

  accepts(cost: number): boolean {
    return (
      cost < this.#lowest ||
      (this.#byKey.size < MAX_DIVISIONS && cost <= this.#limit())
    )
  }

  add(cost: number, teamOf: readonly number[]): void {
    if (cost < this.#lowest) {
      this.#lowest = cost
      const limit = this.#limit()
      for (const [key, division] of this.#byKey) {
        if (division.cost > limit) this.#byKey.delete(key)
      }
    }
    if (this.#byKey.size >= MAX_DIVISIONS) return
    const canonical = inOrderOfAppearance(teamOf)
    const key = canonical.join()
    if (!this.#byKey.has(key)) {
      this.#byKey.set(key, { cost, teamOf: canonical })
    }
  }

  divisions(): (readonly number[])[] {
    return [...this.#byKey.values()].map(({ teamOf }) => teamOf)
  }

  #limit(): number {
    return this.#lowest * NEAR_LOWEST_COST + this.#rounding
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
