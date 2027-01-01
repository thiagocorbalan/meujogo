import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { toast, Toaster } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { MatchCommand } from "@meujogo/engines"
import { ACCOUNT_CHANGED_TEXT, AccountChangedError } from "../../../lib/account-errors"
import { ApiError } from "../../../lib/api-client"
import { CommandRefused, GatewayUnavailable, SignInRequired } from "../application/match-gateway"
import type { SendingStop } from "../application/sending-stops"
import { exampleMatch, idOf, PLAYERS } from "../application/testing/example"
import { tellFailure } from "./failure-notice"
import { tellEmptied, tellExpired, tellNotKept, tellRejection, tellStop } from "./queue-notices"

const goal: MatchCommand = { type: "goal", clientEventId: idOf(5), playedS: 60, seenPauses: [], playerId: PLAYERS.ANA, isPenalty: false }
const pause: MatchCommand = { type: "pause", clientEventId: idOf(6), playedS: 60 }
const given = (command: MatchCommand, key = 1) => ({ key, command, givenAtMs: 0, givenAtWallMs: new Date(2026, 10, 10, 20).getTime() })
const rejected = (command: MatchCommand, key = 1) => ({ ...given(command, key), code: "match_not_running" })
const nameOf = (id: string) => exampleMatch().people.find((one) => one.id === id)!.name
const texts = () => screen.queryAllByRole("listitem").map((one) => one.textContent)
const showsOnly = (text: unknown) => waitFor(() => expect(texts()).toEqual([text]))

beforeEach(() => {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  render(<Toaster />)
})

afterEach(() => {
  toast.dismiss()
  cleanup()
})

describe("what waits on the device", () => {
  const stopOf = (fields: Partial<SendingStop>): SendingStop => ({ error: new GatewayUnavailable(), pending: [given(goal)], isRepeated: false, ...fields })

  test("is told in one notice for each match, which gives way to the one that everything went", async () => {
    tellStop("m1", stopOf({}))
    tellStop("m1", stopOf({ pending: [given(goal), given(pause, 2)] }))
    await showsOnly("Sem conexão · 2 lances para enviar")
    tellEmptied("m1", { hasSent: true })

    await showsOnly("Lances enviados.")
  })

  test("goes away without a word when nothing of it was sent", async () => {
    tellStop("m1", stopOf({}))
    await showsOnly("Sem conexão · 1 lance para enviar")
    tellEmptied("m1", { hasSent: false })

    await waitFor(() => expect(texts()).toEqual([]))
  })

  test("is not told again by each try that nobody asked for", async () => {
    tellStop("m1", stopOf({ isRepeated: true }))

    expect(toast.getToasts()).toEqual([])
  })

  test.each([
    ["the session is over", new SignInRequired(new ApiError(401, "unauthenticated", "Entre.")), /^1 lance para enviar\. Sua sessão acabou/],
    ["another account signed in", new SignInRequired(new AccountChangedError(null)), new RegExp(`^${ACCOUNT_CHANGED_TEXT}$`)],
  ])("when %s, says it", async (_, error, text) => {
    tellStop("m1", stopOf({ error }))

    await showsOnly(expect.stringMatching(text))
  })

  test("and could not even be kept is told", async () => {
    tellNotKept()

    await showsOnly("O lance não foi registrado. Este aparelho não conseguiu guardar.")
  })
})

describe("what did not go in", () => {
  const ended = new CommandRefused("match_not_running")

  test.each([
    ["one, of a match that was over", ended, [goal], `1 lance não entrou: a partida já tinha acabado. Gol de ${nameOf(PLAYERS.ANA)}.`],
    [
      "two for the same reason",
      ended,
      [goal, pause],
      `2 lances não entraram: a partida já tinha acabado. Gol de ${nameOf(PLAYERS.ANA)} e a pausa.`,
    ],
  ])("%s, is told in one notice", async (_, error, commands, text) => {
    tellRejection(exampleMatch(), { error, commands: commands.map((command, key) => rejected(command, key)) })

    await showsOnly(text)
  })

  test.each([
    ["the match that is open", exampleMatch(), `2 lances não entraram: não encontramos o que você procurou. Gol de ${nameOf(PLAYERS.ANA)} e a pausa.`],
    ["a match that cannot be read", null, "2 lances não entraram: não encontramos o que você procurou."],
  ])("because nothing was found, of %s, is told in the words of the API", async (_, match, text) => {
    tellRejection(match, { error: new CommandRefused("not_found"), commands: [rejected(goal, 1), rejected(pause, 2)] })

    await showsOnly(text)
  })

  describe("because it was too old", () => {
    const AFTER_MIDNIGHT = Date.UTC(2026, 10, 11, 3, 20)
    const GAME = "2026-11-10T23:00:00.000Z"
    const old = (key: number, gameStartsAt?: string) => ({ ...rejected(goal, key), givenAtWallMs: AFTER_MIDNIGHT, gameStartsAt })

    test("is told with the day of the game, in one notice for all its matches", async () => {
      tellExpired("s1", [old(1, GAME)])
      await showsOnly("1 lance do jogo de 10/11 não foi enviado.")
      tellExpired("s1", [old(2, GAME), old(3, GAME)])

      await showsOnly("3 lances do jogo de 10/11 não foram enviados.")
    })

    test("is told apart for each game, and counts again after the notice is gone", async () => {
      tellExpired("s1", [old(1, GAME)])
      toast.dismiss()
      await waitFor(() => expect(texts()).toEqual([]))
      tellExpired("s1", [old(2, GAME)])
      tellExpired("s2", [old(3, "2026-11-03T23:00:00.000Z")])

      await waitFor(() => expect(texts().toSorted()).toEqual(["1 lance do jogo de 03/11 não foi enviado.", "1 lance do jogo de 10/11 não foi enviado."]))
    })

    test("without the day of the game, is told with the one of the tap", async () => {
      tellExpired("s1", [old(1)])

      await showsOnly("1 lance do jogo de 11/11 não foi enviado.")
    })
  })

  test("is told without names when the match cannot be read", async () => {
    tellRejection(null, { error: ended, commands: [rejected(goal)] })

    await showsOnly("1 lance não entrou: a partida já tinha acabado.")
  })
})

test.each([
  ["may have ended", true, "A partida 1 pode não ter sido encerrada. Ficamos sem resposta: confira a partida."],
  ["did not end", false, expect.stringMatching(/^A partida 1 não foi encerrada\. /)],
])("the end without an answer says that the match %s", async (_, mayBeWritten, text) => {
  tellFailure(exampleMatch(), { command: { type: "finish" }, error: new GatewayUnavailable(), mayBeWritten, isAwaited: () => false })

  await showsOnly(text)
})
