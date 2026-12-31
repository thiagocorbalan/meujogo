import type { Match, MatchEvent, MatchTeam, TiebreakRequest } from "@meujogo/shared"
import { displayName } from "../../players/player-names"
import type { EventIntent } from "../application/command-of"
import type { FailedCommand } from "../application/command-store"
import type { EventChange } from "../application/event-change"
import type { GatewayCommand } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"
import { chronological } from "../application/timeline-of"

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
  return chronological(match.events)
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

/** "Gol contra", for what is said about an event, whether it was recorded or only asked for. */
function kindOf(event: EventIntent | MatchEvent): string {
  switch (event.type) {
    case "goal":
      return event.isPenalty ? "gol de pênalti" : "gol"
    case "own_goal":
      return "gol contra"
    case "missed_penalty":
      return "pênalti"
  }
}

export const undoneText = (event: EventIntent | MatchEvent, name: string) => `${capitalized(kindOf(event))} de ${name} desfeito.`

/** "Desfazer o gol de Guga?" */
export function questionAbout(verb: string, match: Pick<Match, "teams">, event: MatchEvent): string {
  return `${verb} o ${kindOf(event)} de ${playerNameIn(match, event.playerId)}?`
}

function capitalized(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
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

const VOIDED_BY_ADMIN_TEXT = "Esse lance já foi mexido pelo admin."

type Failure = Pick<FailedCommand, "command" | "mayBeWritten">

type ToldMatch = Pick<Match, "teams" | "number" | "events" | "voidedEventIds">

/** Without an answer, only the match can tell whether it worked. */
export function failureText(match: ToldMatch, { command, mayBeWritten }: Failure, reason: string): string {
  if (command.type === "undo" && !mayBeWritten && match.voidedEventIds.includes(command.targetId)) return VOIDED_BY_ADMIN_TEXT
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
    case "undo":
      return "O lance não foi desfeito."
    default:
      return "O lance não foi registrado."
  }
}

function failedOf(match: ToldMatch, command: GatewayCommand) {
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
    case "undo": {
      const event = match.events.find(({ id }) => id === command.targetId)
      const subject = event ? `${capitalized(kindOf(event))} de ${playerNameIn(match, event.playerId)}` : "O lance"
      return { subject, done: "desfeito", whereToCheck: "a linha do tempo" }
    }
    case "pause":
      return { subject: "A pausa", done: "registrada", whereToCheck: "o cronômetro" }
    case "resume":
      return { subject: "A volta do cronômetro", done: "registrada", whereToCheck: "o cronômetro" }
    case "finish":
      return { subject: `A partida ${String(match.number)}`, done: "encerrada", whereToCheck: "a partida" }
  }
}

export const CHANGED_ELSEWHERE_TEXT = "Esse lance já foi mexido em outro aparelho. Feche e confira a linha do tempo."
/** Of what was asked before, got no answer and is in the match. */
export const EARLIER_LANDED_TEXT = "O envio anterior deu certo. Feche e confira a linha do tempo."

/** What the admin did to the events. */
export function changedText(match: Pick<Match, "teams">, change: EventChange): string {
  switch (change.type) {
    case "correct":
      return "Lance corrigido. Placar recalculado."
    case "delete":
      return "Lance excluído. Placar recalculado."
    case "late": {
      const { playerId, isPenalty, isOwnGoal } = change.goal
      const goal: EventIntent = isOwnGoal ? { type: "own_goal", playerId } : { type: "goal", playerId, isPenalty }
      return noticeOf(goal, playerNameIn(match, playerId))
    }
  }
}

/** For whoever signed in since then. */
export function unchangedText({ type }: EventChange): string {
  switch (type) {
    case "correct":
      return "O lance não foi corrigido."
    case "delete":
      return "O lance não foi excluído."
    case "late":
      return "O gol esquecido não foi registrado."
  }
}

/** For who operates the match, when it was not them. */
export function endedText({ endedBy }: Pick<Match, "endedBy">): string {
  return endedBy ? `A partida foi encerrada por ${endedBy.name}.` : "A partida foi encerrada."
}

/** What became of the draw that the person was still looking at. `null` while it waits. */
export function settledText(
  { status, advancingTeamId }: Pick<Match, "status" | "advancingTeamId">,
  /** Whether it may have been a try from here. */
  isInDoubt: boolean
): string | null {
  if (status === "awaiting_tiebreak") return null
  if (status === "in_progress") return isInDoubt ? "A partida já voltou." : "Outra pessoa já voltou para a partida."
  if (!advancingTeamId) return "O placar mudou, e a partida já não está empatada."
  return isInDoubt ? "Quem fica já foi escolhido." : "Outra pessoa já escolheu quem fica."
}

/** For whoever signed in since then. */
export function unsettledText({ action }: TiebreakRequest): string {
  return action === "cancel" ? "A partida não voltou." : "Quem fica não foi escolhido."
}
