import type { Match, MatchEvent, MatchTeam } from "@meujogo/shared"
import { displayName } from "../../players/player-names"
import type { MatchIntent } from "../application/command-of"

/** "2'", as in football: the 1st minute goes until second 59. */
export function minuteLabel(minuteS: number): string {
  return `${String(Math.floor(minuteS / 60) + 1)}'`
}

export function playerNameIn({ teams }: Pick<Match, "teams">, playerId: string): string {
  const player = [...teams.a.players, ...teams.b.players].find(({ id }) => id === playerId)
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

type EventIntent = Extract<MatchIntent, { playerId: string }>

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
