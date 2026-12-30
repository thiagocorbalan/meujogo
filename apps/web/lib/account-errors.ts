export const ACCOUNT_CHANGED_TEXT = "Outra conta entrou neste navegador."

/** For `unsaved`, when an earlier try had no answer: it may have been saved, so the notice cannot deny it. */
export const MAYBE_SAVED = ""

/** The write was not sent, because the session is not, or may not be, of the account that asked for it. */
export class AccountNotConfirmedError extends Error {
  constructor(cause?: unknown) {
    super("The session is not known to be of the account that asked", { cause })
    this.name = "AccountNotConfirmedError"
  }
}

/** Somebody else signed in on another tab, and the session is theirs now. */
export class AccountChangedError extends AccountNotConfirmedError {
  /** What was not done, for the notice. `null` when whoever asked tells it, or has nothing to tell. */
  readonly unsaved: string | null

  constructor(unsaved: string | null) {
    super()
    this.name = "AccountChangedError"
    this.unsaved = unsaved
  }
}

/** For the errors written next to a button: a notice already tells that the account changed. */
export function withoutAccountChange<Result extends { error: Error | null }>(result: Result): Result {
  return result.error instanceof AccountChangedError ? { ...result, error: null } : result
}
