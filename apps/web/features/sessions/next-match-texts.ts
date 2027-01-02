import type { GameSessionStatus, NextMatch, SessionMatch, TeamIdentity } from "@meujogo/shared"

/** Only the first match waits for who stays. */
export const TIEBREAK_TEXT = "Partida 1 empatada. Falta escolher quem fica."
export const CHOOSE_QUEUE_TEAM = "Escolha em qual time a fila entra"
export const CHOOSE_WHO_LEAVES = "Escolha quem sai"
export const ONLY_ADMIN_CHOOSES = "Só o admin escolhe quem sai"

/** What happened on another device, one sentence each. */
export const CHANGE_TEXTS = {
  suggestion: "A sugestão mudou.",
  team: (name: string) => `O ${name} mudou.`,
  queueTeam: (name: string) => `A fila agora entra no ${name}.`,
  /** For who may have chosen it with a try that got no answer. */
  queueTeamChosen: "O time que recebe a fila já foi escolhido.",
  leavingTeam: "O time que recebe a fila mudou.",
  leavingCount: (count: number) => (count === 1 ? "Agora sai 1." : `Agora saem ${String(count)}.`),
  entering: "Quem entra mudou.",
  newTeam: (name: string) => `Agora é o ${name}.`,
  rotationGone: "Já não falta escolher quem sai.",
} as const
export const CHECK_AGAIN_TEXT = "Confira antes de continuar."

export const sessionOverText = (status: GameSessionStatus) =>
  `A sessão foi ${status === "canceled" ? "cancelada" : "encerrada"}.`

/** For who had chosen something when the session ended on another device. */
export function lostChoiceText(status: GameSessionStatus): string {
  return `${sessionOverText(status)} O que você escolheu não foi salvo.`
}

/** Why there is no other match to prepare. */
export function openMatchText({ number, status }: Pick<SessionMatch, "number" | "status">): string {
  return status === "awaiting_tiebreak" ? TIEBREAK_TEXT : `A partida ${String(number)} já começou.`
}

type Suggestion = NonNullable<NextMatch["suggestion"]>

/** Why these two play next, in the words of who was on the field in the last match. */
export function reasonText({ teamA, teamB, reason }: Suggestion, lastTeams: readonly TeamIdentity[]): string {
  const leaving = lastTeams.find(({ id }) => id !== teamA.id && id !== teamB.id)?.colorName
  switch (reason) {
    case "same_teams":
      return "Com 2 times, jogam sempre os mesmos."
    case "loser_leaves":
      return leaving ? `${leaving} perdeu e sai.` : `${teamA.colorName} venceu e fica.`
    case "chosen_stays":
      return `Empate: ${teamA.colorName} fica.`
    case "two_in_a_row":
      return leaving ? `${leaving} completou 2 seguidas e sai.` : "Quem completou 2 seguidas sai."
    case "winner_stays":
      return `Vencedor fica: ${teamA.colorName} fica.`
    case "both_leave":
      return "O vencedor completou 2 seguidas, e saem os dois."
    case "longest_on_field":
      // The two can have been there for the same time.
      return leaving ? `${leaving} sai: ninguém está há mais tempo em campo.` : "Sai quem está há mais tempo em campo."
  }
}

/** "Partida 4: Vermelho 1 × 2 Amarelo" */
export function resultText({ number, score }: SessionMatch, [home, away]: readonly TeamIdentity[]): string | null {
  if (!home || !away) return null
  return `Partida ${String(number)}: ${home.colorName} ${String(score.a)} × ${String(score.b)} ${away.colorName}`
}

/** Under "1 de 1" */
export function playedText(plannedMatches: number): string {
  return plannedMatches === 1 ? "partida jogada" : "partidas jogadas"
}

export function matchupText({ teamA, teamB }: { teamA: TeamIdentity; teamB: TeamIdentity }): string {
  return `${teamA.colorName} × ${teamB.colorName}`
}

/** "Entram no Time Preto: 2 da fila" */
export function enteringText({ team, entering }: NonNullable<NextMatch["rotation"]>): string {
  return `${entering.length === 1 ? "Entra" : "Entram"} no ${team.name}: ${String(entering.length)} da fila`
}

export const upcomingText = (suggestion: Suggestion) => `Próxima: ${matchupText(suggestion)}`

/** For who only watches, between two matches. `null` while the answer does not tell. */
export function gapText({ step, suggestion }: Pick<NextMatch, "step" | "suggestion">): string | null {
  switch (step) {
    case "ready":
      return suggestion && upcomingText(suggestion)
    case "queue_team":
      return "Falta escolher em qual time a fila entra."
    case "leaving":
      return "Falta escolher quem sai."
    case "limit_reached":
      return "Foi a última partida."
    case "tiebreak":
    case null:
      return null
  }
}
