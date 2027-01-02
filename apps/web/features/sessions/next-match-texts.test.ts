import type { NextMatch, NextMatchReason } from "@meujogo/shared"
import { expect, test } from "vitest"
import { gapText, reasonText } from "./next-match-texts"
import { nextMatchOf, sessionTeamsOf } from "./test-support"

const [yellow, red, black] = sessionTeamsOf([], [], []) as [Team, Team, Team]
type Team = ReturnType<typeof sessionTeamsOf>[number]

test.each<[NextMatchReason, string]>([
  ["loser_leaves", "Amarelo perdeu e sai."],
  ["chosen_stays", "Empate: Vermelho fica."],
  ["two_in_a_row", "Amarelo completou 2 seguidas e sai."],
  ["winner_stays", "Vencedor fica: Vermelho fica."],
  ["longest_on_field", "Amarelo sai: ninguém está há mais tempo em campo."],
])("%s, when the yellow gives its place to the black", (reason, text) => {
  expect(reasonText({ teamA: red, teamB: black, reason }, [yellow, red])).toBe(text)
})

test("two teams, and two that leave together, name nobody", () => {
  expect(reasonText({ teamA: yellow, teamB: red, reason: "same_teams" }, [yellow, red])).toBe(
    "Com 2 times, jogam sempre os mesmos."
  )
  expect(reasonText({ teamA: black, teamB: yellow, reason: "both_leave" }, [red, red])).toBe(
    "O vencedor completou 2 seguidas, e saem os dois."
  )
})

test.each<[NextMatch["step"], string | null]>([
  ["ready", "Próxima: Vermelho × Preto"],
  ["queue_team", "Falta escolher em qual time a fila entra."],
  ["leaving", "Falta escolher quem sai."],
  ["limit_reached", "Foi a última partida."],
  ["tiebreak", null],
  [null, null],
])("who only watches is told of the step %s", (step, text) => {
  expect(gapText(nextMatchOf({ step }))).toBe(text)
})
