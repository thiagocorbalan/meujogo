import type { GivenCommand } from "./command-queue"
import { SignInRequired } from "./match-gateway"

/** The first of them did not go, and the others wait behind it. */
export type SendingStop = {
  readonly error: unknown
  readonly pending: readonly GivenCommand[]
  /** Nobody asked for this try, nor did anything change since the last one. */
  readonly isRepeated: boolean
}

export type SendingStopsOptions = {
  onStopped: (stop: SendingStop) => void
  /** Nothing is left to send of what waited, here or since before the app was closed. Of it, all may have been refused. */
  onEmptied: (outcome: { readonly hasSent: boolean }) => void
}

/** What the person knows about what waits to be sent. */
export function createSendingStops({ onStopped, onEmptied }: SendingStopsOptions) {
  let told: { count: number; needsSignIn: boolean } | null = null
  let hasSent = false

  return {
    stopped(error: unknown, pending: readonly GivenCommand[], isAsked: boolean): void {
      const now = { count: pending.length, needsSignIn: error instanceof SignInRequired }
      const isTold = told?.count === now.count && told.needsSignIn === now.needsSignIn
      told = now
      onStopped({ error, pending, isRepeated: !isAsked && isTold })
    },
    /** One that the person just gave is only told apart when it had to wait. */
    sent({ isJustGiven }: { isJustGiven: boolean }): void {
      if (told || !isJustGiven) hasSent = true
    },
    emptied(): void {
      const outcome = { hasSent }
      const hasWaited = told !== null || hasSent
      told = null
      hasSent = false
      if (hasWaited) onEmptied(outcome)
    },
  }
}
