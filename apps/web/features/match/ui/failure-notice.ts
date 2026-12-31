import { toastFailure } from "@meujogo/ui/components/ui/sonner"
import { codeOf, fieldErrorsOf } from "../../../lib/api-client"
import { failureReason } from "../../courts/save-failure"
import { GOALKEEPER_CHANGED_TEXT } from "../../lineup/lineup-texts"
import type { NightSquad } from "../../lineup/squad"
import type { FailedCommand } from "../application/create-match-commands"
import type { GatewayCommand, ReceivedMatch } from "../application/match-gateway"
import { toAppError } from "./match-errors"
import { failureText, unansweredEndText } from "./match-texts"

const TIME_CHANGED_TEXT = "O tempo da partida já tinha mudado."

/** Unless whoever asked is still there to tell it. Gives the notice, when there is one. */
export function tellFailure(
  match: ReceivedMatch,
  { isAwaited, mayBeWritten, ...failure }: FailedCommand,
  squad?: NightSquad
): string | number | null {
  if (isAwaited()) return null
  if (mayBeWritten) return toastFailure(unansweredEndText(match))
  return toastFailure(failureText(match, { ...failure, squad }, reasonOf(failure)))
}

export function reasonOf({ command, error }: { command: GatewayCommand; error: unknown }): string {
  const cause = toAppError(error)
  const isOfGoalkeeper = command.type === "goalkeeper_change" && codeOf(cause) === "second_goalkeeper"
  if (isOfGoalkeeper) return GOALKEEPER_CHANGED_TEXT
  return isOfTime(cause) ? TIME_CHANGED_TEXT : failureReason(cause)
}

/** The seconds are from the clock, and not from something that the person filled in. */
function isOfTime(cause: Error): boolean {
  return codeOf(cause) === "validation_failed" && Object.keys(fieldErrorsOf(cause)).some((field) => /(^|\.)(playedS|pausedForS)$/.test(field))
}
