import type { DayRanking } from "@meujogo/shared"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClientProvider } from "@tanstack/react-query"
import { afterEach, describe, expect, test, vi } from "vitest"
import { createQueryClient } from "../../lib/query-client"
import { refusal, SLUG, stubApi } from "../players/test-support"
import { closed, CLOSING_ROUTES } from "./closing-test-support"
import { DayLists } from "./day-lists"
import { rankingOf, scorerOf } from "./day-ranking-testing"
import { dayRankingKey } from "./session-keys"
import { ana, bia, black, caio, duda, red } from "./next-match-test-support"
import { identityOf, later } from "./test-support"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const ROUTE = CLOSING_ROUTES.ranking
const full = rankingOf({
  scorers: [
    scorerOf(ana, { goals: 3, penaltyGoals: 1, matches: 4, wins: 2 }),
    scorerOf({ ...bia, nickname: "Bibi", isMe: true }, { goals: 3, matches: 4, wins: 2 }),
    scorerOf(caio, { goals: 1, position: 3, matches: 1 }),
  ],
  assists: [{ player: caio, position: 1, assists: 1, matches: 1, wins: 0 }],
  penalties: [
    { player: ana, taken: 2, scored: 1, saved: 0 },
    { player: duda, taken: 0, scored: 0, saved: 1 },
  ],
  ownGoals: [{ player: duda, ownGoals: 2 }],
})

function open(answer: () => Response | Promise<Response>) {
  const api = stubApi({ [ROUTE]: answer })
  const queryClient = createQueryClient()
  render(
    <QueryClientProvider client={queryClient}>
      <h1 tabIndex={-1}>Sessão</h1>
      <DayLists slug={SLUG} session={closed} />
    </QueryClientProvider>
  )
  return { api, queryClient }
}

const show = async (ranking: DayRanking) => {
  const opened = open(() => Response.json(ranking))
  await screen.findByRole("heading", { name: "Campeões" })
  return opened
}
const sections = () => screen.getAllByRole("heading", { level: 2 }).map(({ textContent }) => textContent)
const rows = (title: string) =>
  within(screen.getByRole("heading", { name: title }).closest("section")!)
    .getAllByRole("listitem")
    .map(({ textContent }) => textContent)

test("lists who did what, in the order of the API, with the tied ones in the same position", async () => {
  await show(full)

  expect(sections()).toEqual(["Artilharia", "Assistências", "Pênaltis", "Gols contra", "Campeões"])
  expect(rows("Artilharia")).toEqual([
    "11º lugar" + "A" + "Ana" + "4 jogos · 2 vitórias · 1 de pênalti" + "3 gols",
    "11º lugar" + "B" + "Bibi" + "Você · 4 jogos · 2 vitórias" + "3 gols",
    "3" + "C" + "Caio" + "1 jogo · 0 vitórias" + "1 gol",
  ])
  expect(rows("Assistências")).toEqual(["11º lugar" + "C" + "Caio" + "1 jogo · 0 vitórias" + "1 assistência"])
  expect(rows("Pênaltis")).toEqual(["A" + "Ana" + "2 cobrados · 1 convertido", "D" + "Duda" + "1 defendido"])
  expect(rows("Gols contra")).toEqual(["D" + "Duda" + "2 gols contra"])
})

test.each([
  ["scorers", "Artilharia"],
  ["assists", "Assistências"],
  ["penalties", "Pênaltis"],
  ["ownGoals", "Gols contra"],
] as const)("without anybody in the %s, its section goes away", async (list, title) => {
  await show({ ...full, [list]: [] })

  expect(sections()).toHaveLength(4)
  expect(sections()).not.toContain(title)
})

test("co-champions have the players of each team, under its name and with the gold ring", async () => {
  await show(
    rankingOf({
      champions: [
        { teamId: red.id, players: [caio] },
        { teamId: black.id, players: [duda, identityOf("Jogador removido")] },
      ],
    })
  )

  expect(rows("Campeões")).toEqual(["C" + "Caio", "D" + "Duda", "JR" + "Jogador removido"])
  expect(screen.getAllByRole("heading", { level: 3 }).map(({ textContent }) => textContent)).toEqual(["Time Vermelho", "Time Preto"])
  expect(document.querySelectorAll("[data-champion]")).toHaveLength(3)
})

describe("the titles of the night", () => {
  const cards = () => within(screen.getByRole("region", { name: "Destaques da noite" })).getAllByRole("img")

  test("come first, in the order of the API, with a card for each one who shares them", async () => {
    const removed = identityOf("Jogador removido")
    await show({
      ...full,
      titles: [
        { type: "night_champion", winners: [duda, removed].map((player) => ({ player, value: 1 })) },
        { type: "top_scorer", winners: [{ player: { ...bia, nickname: "Bibi" }, value: 3 }] },
        {
          type: "unbeaten",
          winners: [
            { player: ana, value: 2 },
            { player: removed, value: 5 },
          ],
        },
        {
          type: "rising_elo",
          winners: [
            { player: ana, value: 14 },
            { player: caio, value: 13 },
          ],
        },
      ],
    })

    expect(sections()[0]).toBe("Destaques da noite")
    expect(cards().map((card) => card.getAttribute("aria-label"))).toEqual([
      "Campeão da noite: Duda, 1º lugar",
      "Campeão da noite: Jogador removido, 1º lugar",
      "Artilheiro da noite: Bibi, 3 gols",
      "Invicto: Ana, 2 noites seguidas sem perder",
      "Invicto: Jogador removido, 5 noites seguidas sem perder",
      "ELO em alta: Ana, +14 de ELO",
      "ELO em alta: Caio, +13 de ELO",
    ])
  })

  test("have no section when nobody won any", async () => {
    await show(full)

    expect(sections()).not.toContain("Destaques da noite")
  })
})

describe("reading the numbers", () => {
  test("says that it is loading", async () => {
    const answer = later()
    open(() => answer.response)
    expect(screen.getByRole("status", { name: "Carregando os números da noite" })).toBeDefined()

    answer.answer(Response.json(full))
    await screen.findByRole("heading", { name: "Artilharia" })
    expect(screen.queryByRole("status")).toBeNull()
  })

  test("a failure can be tried again, and the focus is not lost with the button", async () => {
    const { api } = open(() => refusal(400, "bad", "Não deu."))
    expect((await screen.findByRole("alert")).textContent).toBe("Não deu para carregar os números da noite.")

    api.handlers[ROUTE] = () => Response.json(full)
    const again = screen.getByRole("button", { name: "Tentar de novo" })
    again.focus()
    fireEvent.click(again)
    await screen.findByRole("heading", { name: "Artilharia" })
    expect(screen.queryByRole("alert")).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })

  test("what was read stays when it cannot be read again", async () => {
    const { api, queryClient } = await show(full)
    api.handlers[ROUTE] = () => refusal(400, "bad", "Não deu.")
    const queryKey = dayRankingKey(SLUG, closed.id)
    await queryClient.invalidateQueries({ queryKey })
    await waitFor(() => expect(queryClient.getQueryState(queryKey)?.status).toBe("error"))

    expect(rows("Artilharia")).toHaveLength(3)
    expect(screen.queryByRole("alert")).toBeNull()
  })
})
