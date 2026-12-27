import { DomainError } from "./domain-error.js"

type FieldTexts = Readonly<Record<string, readonly string[]>>

export class NotEnoughDefaultVestsError extends DomainError {
  readonly code = "not_enough_default_vests"
  override readonly details: { readonly fields: FieldTexts }

  constructor(fields: FieldTexts) {
    super()
    this.details = { fields }
  }
}

/** Each team plays with one default vest; the extras do not count. */
export function requireDefaultVests(
  vestSet: readonly { readonly isDefault: boolean }[],
  maxTeams: number,
  describeLack: (defaultVests: number) => FieldTexts
): void {
  const defaultVests = vestSet.filter(({ isDefault }) => isDefault).length
  if (defaultVests < maxTeams) {
    throw new NotEnoughDefaultVestsError(describeLack(defaultVests))
  }
}
