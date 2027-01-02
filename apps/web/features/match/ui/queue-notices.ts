import { toast, toastFailure, toastNotice } from "@meujogo/ui/components/ui/sonner"
import { AccountChangedError } from "../../../lib/account-errors"
import { warnMaybeSaved } from "../../../lib/account-notice"
import { isSessionOver, SESSION_OVER_TEXT } from "../../../lib/api-client"
import type { NightSquad } from "../../lineup/squad"
import { heldText, toSendText } from "../../connection/connection-view"
import { shortDay } from "../../sessions/game-clock"
import { EXPIRED } from "../application/command-sender"
import type { RejectedCommand } from "../application/command-queue"
import type { ReceivedMatch } from "../application/match-gateway"
import type { Rejection } from "../application/refused-commands"
import type { SendingStop } from "../application/sending-stops"
import { reasonOf } from "./failure-notice"
import { toAppError } from "./match-errors"
import { expiredText, failureText, rejectedText } from "./match-texts"
import { withdrawEventNotices } from "./use-event-notice"

export function tellNotKept(): void {
  toastFailure("O lance não foi registrado. Este aparelho não conseguiu guardar.")
}

/** One for each match, which says how many there are by now. */
const stopIdOf = (matchId: string) => `unsent ${matchId}`

/** What waits on the device is on the score of this screen and of no other, so whoever gave it has to know. */
export function tellStop(matchId: string, { error, pending: { length: count }, isRepeated }: SendingStop): void {
  const reason = toAppError(error)
  // Read by the other account, which cannot know that there is something of this one.
  if (reason instanceof AccountChangedError) {
    withdrawEventNotices()
    return warnMaybeSaved()
  }
  if (count === 0 || isRepeated) return
  if (isSessionOver(reason)) withdrawEventNotices()
  const text = isSessionOver(reason) ? `${toSendText(count)}. ${SESSION_OVER_TEXT}` : heldText(count)
  toastFailure(text, { id: stopIdOf(matchId) })
}

/** Those that did not go in have their own notice. */
export function tellEmptied(matchId: string, { hasSent }: { hasSent: boolean }): void {
  toast.dismiss(stopIdOf(matchId))
  if (hasSent) toastNotice("Lances enviados.")
}

/** How many each notice counts, by its game. */
const expired = new Map<string, number>()

/** One for each game, which counts what comes from its other matches while it is on the screen. */
export function tellExpired(sessionId: string, commands: readonly RejectedCommand[]): void {
  const id = `expired ${sessionId}`
  const isShown = toast.getToasts().some((shown) => shown.id === id)
  const count = commands.length + (isShown ? (expired.get(id) ?? 0) : 0)
  expired.set(id, count)
  toastFailure(expiredText(count, gameDayOf(commands)), { id })
}

/** One kept without its game has the day of the tap, which after midnight is the next one. */
function gameDayOf(commands: readonly RejectedCommand[]): string {
  const known = commands.find(({ gameStartsAt }) => gameStartsAt !== undefined)?.gameStartsAt
  return shortDay(known ?? new Date(Math.min(...commands.map(({ givenAtWallMs }) => givenAtWallMs))).toISOString())
}

/** Without the match, there is nobody to name. */
export function tellRejection(match: ReceivedMatch | null, { error, commands }: Rejection, squad?: NightSquad): string | number {
  return toastFailure(rejectionText(match, { error, commands }, squad))
}

/** What the notice says, for who tells it in another place. */
export function rejectionText(match: ReceivedMatch | null, { error, commands: rejected }: Rejection, squad?: NightSquad): string {
  if (error.code === EXPIRED) return expiredText(rejected.length, gameDayOf(rejected))
  const commands = rejected.map(({ command }) => command)
  const [first] = commands
  const known = match && { ...match, people: [...match.people, ...(squad?.players ?? [])] }
  if (error.code === "match_not_running") return rejectedText(known, commands, "A partida já tinha acabado.")
  if (!first || commands.length > 1 || !known) return rejectedText(known, commands, first ? reasonOf({ command: first, error }) : "")
  return failureText(known, { command: first }, reasonOf({ command: first, error }))
}
