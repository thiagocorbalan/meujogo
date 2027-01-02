import type { DayRanking, SessionResult } from "@meujogo/shared"
import { expect, test } from "vitest"
import { result } from "./closing-test-support"
import { rankingOf, scorerOf } from "./day-ranking-testing"
import { ana, black, caio, red, session } from "./next-match-test-support"
import { resultText } from "./result-text"

const URL = "https://app.example/g/racha/sessions/s1"

function textOf(ranking: Partial<DayRanking> = {}, fields: Partial<SessionResult> = {}) {
  return resultText({ session, result: { ...result, ...fields }, ranking: rankingOf(ranking), url: URL })
}

test("tells the champion, the ranking, the top scorer and where to see the rest", () => {
  expect(textOf({ scorers: [scorerOf(ana, { goals: 3 }), scorerOf(caio, { goals: 1, position: 2 })] })).toBe(
    [
      "Sessão de terça, 10/11",
      "Campeão: Time Preto",
      "",
      "Classificação",
      "1º Preto · 3 pontos",
      "2º Amarelo · 1 ponto",
      "3º Vermelho · 0 pontos",
      "",
      "Artilheiro: Ana · 3 gols",
      "",
      URL,
    ].join("\n")
  )
})

test("names everybody who is tied in the first place", () => {
  const [first, second, third] = result.standings
  const text = textOf(
    { scorers: [scorerOf({ ...ana, nickname: "Aninha" }, { goals: 1 }), scorerOf(caio, { goals: 1 })] },
    {
      champions: [red.id, black.id],
      standings: [{ ...third!, position: 1, points: 3 }, first!, { ...second!, position: 3 }],
    }
  )

  expect(text).toContain("Cocampeões: Vermelho e Preto\n")
  expect(text).toContain("1º Vermelho · 3 pontos\n1º Preto · 3 pontos\n3º Amarelo")
  expect(text).toContain("Artilheiros: Aninha e Caio · 1 gol\n")
})

test("without a goal has no top scorer", () => {
  expect(textOf()).not.toContain("Artilheiro")
})

test("has nothing else about a player, and no id out of the link", () => {
  const text = textOf({ scorers: [scorerOf({ ...ana, elo: 1357, position: "goalkeeper" })] })

  expect(text).not.toMatch(/1357|1200|1214|\belo\b|goleiro|goalkeeper|@/i)
  expect(text.replace(URL, "")).not.toMatch(/[0-9a-f]{8}-/)
})
