import { toast, toastFailure } from "@meujogo/ui/components/ui/sonner"
import { codeOf } from "../../../lib/api-client"
import { failureReason } from "../../courts/save-failure"
import { GOALKEEPER_CHANGED_TEXT } from "../../lineup/lineup-texts"
import type { FailedCommand } from "../application/command-store"
import type { ReceivedMatch } from "../application/match-gateway"
import { toAppError } from "./match-errors"
import { failureText } from "./match-texts"

/** Unless whoever asked is still there to tell it. */
export function tellFailure(match: ReceivedMatch, failure: FailedCommand): void {
  if (failure.isAwaited()) return
  toastFailure(failureText(match, failure, reasonOf(failure)), { id: toastIdOf(failure) })
}

function reasonOf({ command, error }: FailedCommand): string {
  const cause = toAppError(error)
  const isOfGoalkeeper = command.type === "goalkeeper_change" && codeOf(cause) === "second_goalkeeper"
  return isOfGoalkeeper ? GOALKEEPER_CHANGED_TEXT : failureReason(cause)
}

export function dismissFailure(failure: FailedCommand): void {
  toast.dismiss(toastIdOf(failure))
}

/** Another one each time, because a retry can fail with the same identity. */
function toastIdOf({ clientEventId, momentMs }: FailedCommand): string {
  return `${clientEventId} ${String(momentMs)}`
}
