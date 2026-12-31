import type { Match, MatchEvent, MatchTeam, TiebreakRequest } from "@meujogo/shared"
import { enteredText, goalNameOf, inGoalText, injuredText } from "../../lineup/lineup-texts"
import { displayName } from "../../players/player-names"
import { isOfLineup, type EventIntent, type LineupIntent } from "../application/command-of"
import type { EventChange } from "../application/event-change"
import type { FailedCommand } from "../application/create-match-commands"
import type { GatewayCommand } from "../application/match-gateway"
import { teamsOf } from "../application/on-field"
import type { NightSquad } from "../../lineup/squad"
import { chronological } from "../application/timeline-of"

/** "2'", as in football: the 1st minute goes until second 59. */
export function minuteLabel(minuteS: number): string {
  return `${String(Math.floor(minuteS / 60) + 1)}'`
}

export function playerNameIn({ people }: Pick<Match, "people">, playerId: string): string {
  const player = people.find(({ id }) => id === playerId)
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

type Told = Pick<Match, "teams" | "people">

/** Of the timeline. */
export function eventText(match: Told, event: MatchEvent): string {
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
    case "substitution":
      return `Sai ${name}, entra ${related ?? "Jogador"}${CHANGE_REASONS[event.reason]}`
    case "injury":
      return `${name} se machucou${related ? ` · entra ${related}` : ""}`
    case "goalkeeper_change":
      return inGoalText(name, goalNameOf(event.slot, teamsOf(match)))
  }
}

const CHANGE_REASONS = { fatigue: " · cansaço", rotation: " · rodízio", none: "" } as const

type Named = EventIntent | LineupIntent | MatchEvent

/** "Gol contra", for what is said about an event, whether it was recorded or only asked for. */
function kindOf(event: Named): string {
  switch (event.type) {
    case "goal":
      return event.isPenalty ? "gol de pênalti" : "gol"
    case "own_goal":
      return "gol contra"
    case "missed_penalty":
      return "pênalti"
    case "substitution":
      return "troca"
    case "injury":
      return "lesão"
    case "goalkeeper_change":
      return "troca de goleiro"
  }
}

/** Whom an event is said to be of. */
export function subjectIdOf(event: Named): string {
  return "playerId" in event ? event.playerId : event.type === "goalkeeper_change" ? event.inPlayerId : event.outPlayerId
}

/** "Troca de Guga". The one of the goalkeeper is of the goal, and not of a player. */
function namedOf(event: Named, name: string): string {
  return event.type === "goalkeeper_change" ? kindOf(event) : `${kindOf(event)} de ${name}`
}

export const undoneText = (event: Named, name: string) =>
  `${capitalized(namedOf(event, name))} ${isOfLineup(event) ? "desfeita" : "desfeito"}.`

/** "Desfazer o gol de Guga?" */
export function questionAbout(verb: string, match: Pick<Match, "people">, event: MatchEvent): string {
  return `${verb} ${isOfLineup(event) ? "a" : "o"} ${namedOf(event, playerNameIn(match, event.playerId))}?`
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

/** The same for who changed on the field. */
export function lineupNoticeOf(match: Told, intent: LineupIntent): string {
  const nameOf = (playerId: string) => playerNameIn(match, playerId)
  if (intent.type === "goalkeeper_change") return `${inGoalText(nameOf(intent.inPlayerId), goalNameOf(intent.slot, teamsOf(match)))}.`
  const { outPlayerId, inPlayerId } = intent
  return inPlayerId === undefined ? injuredText(nameOf(outPlayerId)) : enteredText(nameOf(inPlayerId), nameOf(outPlayerId))
}

const VOIDED_BY_ADMIN_TEXT = "Esse lance já foi mexido pelo admin."

type Failure = Pick<FailedCommand, "command" | "mayBeWritten"> & {
  /** Who was asked to come in may not be in the match. */
  readonly squad?: NightSquad | undefined
}

type ToldMatch = Pick<Match, "people" | "number" | "events" | "voidedEventIds">

/** Without an answer, only the match can tell whether it worked. */
export function failureText(match: ToldMatch, { command, mayBeWritten, squad }: Failure, reason: string): string {
  if (command.type === "undo" && !mayBeWritten && match.voidedEventIds.includes(command.targetId)) return VOIDED_BY_ADMIN_TEXT
  const { subject, done, whereToCheck } = failedOf({ ...match, people: [...match.people, ...(squad?.players ?? [])] }, command)
  if (mayBeWritten) return `${subject} pode não ter sido ${done}. Ficamos sem resposta: confira ${whereToCheck}.`
  return `${subject} não foi ${done}. ${reason}`
}

/** For whoever signed in since then, so without the score or the number of the match. */
export const UNFINISHED_TEXT = "A partida não foi encerrada."

/** Also for whoever signed in since then, so without the players. */
export function unsentText(count: number): string {
  return count === 1 ? "1 lance não foi enviado." : `${String(count)} lances não foram enviados.`
}

/** "2 lances para enviar" */
export function toSendText(count: number): string {
  return `${String(count)} ${count === 1 ? "lance" : "lances"} para enviar`
}

export function expiredText(count: number, day: string): string {
  return count === 1 ? `1 lance do jogo de ${day} não foi enviado.` : `${String(count)} lances do jogo de ${day} não foram enviados.`
}

/** How many did not go in, why, and which: "2 lances não entraram: a partida já tinha acabado. Gol de Ana e pausa." */
export function rejectedText(match: ToldMatch | null, commands: readonly GatewayCommand[], reason: string): string {
  const count = commands.length === 1 ? "1 lance não entrou" : `${String(commands.length)} lances não entraram`
  const which = match ? commands.map((command) => failedOf(match, command).subject) : []
  return [`${count}: ${uncapitalized(reason)}`, which.length > 0 ? `${capitalized(listed(which))}.` : ""].filter(Boolean).join(" ")
}

const list = new Intl.ListFormat("pt-BR")

/** What starts each one is a common word, and not a name. */
function listed(subjects: readonly string[]): string {
  return list.format(subjects.map(uncapitalized))
}

function uncapitalized(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1)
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
    case "substitution": {
      const subject = `Troca de ${playerNameIn(match, command.outPlayerId)} por ${playerNameIn(match, command.inPlayerId)}`
      return { subject, done: "registrada", whereToCheck: "a linha do tempo" }
    }
    case "injury": {
      const subject = `Lesão de ${playerNameIn(match, command.outPlayerId)}`
      return { subject, done: "registrada", whereToCheck: "a linha do tempo" }
    }
    case "goalkeeper_change":
      return { subject: "Troca de goleiro", done: "registrada", whereToCheck: "a linha do tempo" }
    case "undo": {
      const event = match.events.find(({ id }) => id === command.targetId)
      const subject = event ? capitalized(namedOf(event, playerNameIn(match, event.playerId))) : "O lance"
      return { subject, done: event && isOfLineup(event) ? "desfeita" : "desfeito", whereToCheck: "a linha do tempo" }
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
export function changedText(match: Pick<Match, "people">, change: EventChange): string {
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
