import type { SaveRefusal } from "@meujogo/shared"

const LIST = new Intl.ListFormat("pt-BR", { type: "conjunction" })

export function saveRefusalText(refusal: SaveRefusal): string {
  switch (refusal.code) {
    case "not_enough_players":
      return `${refusal.missingPlayers === 1 ? "Falta" : "Faltam"} ${countOfPlayers(refusal.missingPlayers)}.`
    case "team_size":
      return `Cada time precisa de ${countOfPlayers(refusal.playersPerTeam)}.`
    case "distributed_team_size":
      return `Cada time precisa de pelo menos ${countOfPlayers(refusal.minPlayersPerTeam)}, com no máximo 1 de diferença.`
    case "saved_team_sizes":
      return `Falta gente para completar. Os times precisam ficar com ${LIST.format(refusal.sizes.map(String))} jogadores.`
    case "queue_grew":
      return refusal.maxQueued === 0 ? "Ninguém pode ficar na fila." : `No máximo ${String(refusal.maxQueued)} na fila.`
    case "goalkeeper_in_team":
      return "Goleiro não entra nos times de linha."
    case "invalid_teams":
      return "Não dá para salvar esses times. Sorteia de novo."
  }
}

function countOfPlayers(count: number): string {
  return count === 1 ? "1 jogador" : `${String(count)} jogadores`
}
