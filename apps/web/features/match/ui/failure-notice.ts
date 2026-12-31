import { toast, toastFailure } from "@meujogo/ui/components/ui/sonner"
import { failureReason } from "../../courts/save-failure"
import type { FailedCommand } from "../application/command-store"
import type { ReceivedMatch } from "../application/match-gateway"
import { toAppError } from "./match-errors"
import { failureText } from "./match-texts"

/** Unless whoever asked is still there to tell it. */
export function tellFailure(match: ReceivedMatch, failure: FailedCommand): void {
  if (failure.isAwaited()) return
  toastFailure(failureText(match, failure, failureReason(toAppError(failure.error))), { id: toastIdOf(failure) })
}

export function dismissFailure(failure: FailedCommand): void {
  toast.dismiss(toastIdOf(failure))
}

/** Another one each time, because a retry can fail with the same identity. */
function toastIdOf({ clientEventId, momentMs }: FailedCommand): string {
  return `${clientEventId} ${String(momentMs)}`
}
