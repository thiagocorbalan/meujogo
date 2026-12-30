import type { SaveRefusal } from "@meujogo/shared"
import { expect, test } from "vitest"
import { saveRefusalText } from "./save-refusal-text"

test.each<[SaveRefusal, string]>([
  [{ code: "not_enough_players", missingPlayers: 1 }, "Falta 1 jogador."],
  [{ code: "not_enough_players", missingPlayers: 3 }, "Faltam 3 jogadores."],
  [{ code: "team_size", playersPerTeam: 1 }, "Cada time precisa de 1 jogador."],
  [{ code: "team_size", playersPerTeam: 5 }, "Cada time precisa de 5 jogadores."],
  [
    { code: "distributed_team_size", minPlayersPerTeam: 1 },
    "Cada time precisa de pelo menos 1 jogador, com no máximo 1 de diferença.",
  ],
  [
    { code: "distributed_team_size", minPlayersPerTeam: 5 },
    "Cada time precisa de pelo menos 5 jogadores, com no máximo 1 de diferença.",
  ],
  [
    { code: "saved_team_sizes", sizes: [2, 3] },
    "Falta gente para completar. Os times precisam ficar com 2 e 3 jogadores.",
  ],
  [
    { code: "saved_team_sizes", sizes: [4, 5, 5] },
    "Falta gente para completar. Os times precisam ficar com 4, 5 e 5 jogadores.",
  ],
  [{ code: "queue_grew", maxQueued: 0 }, "Ninguém pode ficar na fila."],
  [{ code: "queue_grew", maxQueued: 2 }, "No máximo 2 na fila."],
  [{ code: "goalkeeper_in_team" }, "Goleiro não entra nos times de linha."],
  [{ code: "invalid_teams" }, "Não dá para salvar esses times. Sorteia de novo."],
])("%o says why the teams cannot be saved", (refusal, text) => {
  expect(saveRefusalText(refusal)).toBe(text)
})
