import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"
import { displayName } from "../../players/player-names"
import type { EventIntent } from "../application/command-of"
import type { FailedCommand } from "../application/command-store"
import type { GatewayCommand } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"

/** "2'", as in football: the 1st minute goes until second 59. */
export function minuteLabel(minuteS: number): string {
  return `${String(Math.floor(minuteS / 60) + 1)}'`
}

export function playerNameIn(match: Pick<Match, "teams">, playerId: string): string {
  const player = teamsOf(match)
    .flatMap(({ players }) => players)
    .find(({ id }) => id === playerId)
  return player ? displayName(player) : "Jogador"
}

/** "Guga 2'" and "Rafa 5' pen". An own goal is nobody's in the list. */
export function scorersOf(match: Match, team: MatchTeam): string[] {
  return match.events
    .filter((event) => event.type === "goal" && event.teamId === team.id)
    .map((event) => {
      const minute = event.minuteS === null ? null : minuteLabel(event.minuteS)
      return [playerNameIn(match, event.playerId), minute, isPenaltyGoal(event) ? "pen" : null].filter(Boolean).join(" ")
    })
}

export function isPenaltyGoal(event: MatchEvent): boolean {
  return event.type === "goal" && event.isPenalty
}

/** Of the timeline. */
export function eventText(match: Pick<Match, "teams">, event: MatchEvent): string {
  const name = playerNameIn(match, event.playerId)
  const related = event.relatedPlayerId === null ? null : playerNameIn(match, event.relatedPlayerId)
  switch (event.type) {
    case "goal":
      if (event.isPenalty) return `Gol de pênalti de ${name}`
      return `Gol de ${name}${related ? ` · assist. ${related}` : ""}`
    case "own_goal":
      return `Gol contra de ${name}`
    case "missed_penalty":
      if (event.result === "off_target") return `Pênalti de ${name} pra fora`
      return `Pênalti de ${name} defendido${related ? ` por ${related}` : ""}`
  }
}

/** What is said right after it is recorded. */
export function noticeOf(intent: EventIntent, name: string): string {
  switch (intent.type) {
    case "goal":
      return intent.isPenalty ? `Gol de pênalti de ${name} registrado` : `Gol de ${name} registrado`
    case "own_goal":
      return `Gol contra de ${name} registrado`
    case "missed_penalty":
      return intent.result === "saved" ? `Pênalti de ${name} defendido` : `Pênalti de ${name} pra fora`
  }
}

type Failure = Pick<FailedCommand, "command" | "mayBeWritten">

/** Without an answer, only the match can tell whether it worked. */
export function failureText(match: Pick<Match, "teams" | "number">, { command, mayBeWritten }: Failure, reason: string): string {
  const { subject, done, whereToCheck } = failedOf(match, command)
  if (mayBeWritten) return `${subject} pode não ter sido ${done}. Ficamos sem resposta: confira ${whereToCheck}.`
  return `${subject} não foi ${done}. ${reason}`
}

/** For whoever signed in since then, so without the players, the score or the number of the match. */
export function unsentText({ type }: GatewayCommand): string {
  switch (type) {
    case "pause":
      return "A pausa não foi registrada."
    case "resume":
      return "A volta do cronômetro não foi registrada."
    case "finish":
      return "A partida não foi encerrada."
    default:
      return "O lance não foi registrado."
  }
}

function failedOf(match: Pick<Match, "teams" | "number">, command: GatewayCommand) {
  const recorded = (subject: string, whereToCheck: string) => ({ subject, done: "registrado", whereToCheck })
  switch (command.type) {
    case "goal":
      return recorded(`${command.isPenalty ? "Gol de pênalti" : "Gol"} de ${playerNameIn(match, command.playerId)}`, "o placar")
    case "own_goal":
      return recorded(`Gol contra de ${playerNameIn(match, command.playerId)}`, "o placar")
    case "missed_penalty":
      return recorded(`Pênalti de ${playerNameIn(match, command.playerId)}`, "a linha do tempo")
    case "assist": {
      const subject = `Assistência de ${playerNameIn(match, command.assistPlayerId)}`
      return { subject, done: "registrada", whereToCheck: "a linha do tempo" }
    }
    case "pause":
      return { subject: "A pausa", done: "registrada", whereToCheck: "o cronômetro" }
    case "resume":
      return { subject: "A volta do cronômetro", done: "registrada", whereToCheck: "o cronômetro" }
    case "finish":
      return { subject: `A partida ${String(match.number)}`, done: "encerrada", whereToCheck: "a partida" }
  }
}
