import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { Match, MatchEvent, RecordEventRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, signInOnAnotherTab } from "../../access/test-support"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal } from "../../players/test-support"
import { identityOf, later } from "../../sessions/test-support"
import { button, changeElsewhere, goalOf, idOf, matchWith, openMatch, PLACE, PLAYERS, ROUTES, scoreIs, startMatch, type OpenedMatch } from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

/** What just showed up starts to take the taps. */
const settle = () => vi.advanceTimersByTime(500)
const refreshed = (api: OpenedMatch) => waitFor(() => expect(api.queryClient.isFetching() + api.queryClient.isMutating()).toBe(0))
const lost = () => Promise.reject(new TypeError("Failed to fetch"))
const undoButton = () => screen.queryByRole("button", { name: "Desfazer" })
const undone = (event: MatchEvent) => matchWith([], { voidedEventIds: [event.id] })
const undoes = (api: OpenedMatch) => api.writes().filter(({ route }) => route === ROUTES.undo)
const last = goalOf(1, ANA)
const withLast = (event = last) => matchWith([event], { undoableEventId: event.id })

/** The API takes the goals and the assists, and undoes the last one. */
function takeEverything(api: OpenedMatch) {
  api.handlers[ROUTES.events] = ({ body }) => {
    const { clientEventId: id, playerId } = body as RecordEventRequest
    const player = [KEEPER, ANA, CAIO].find((one) => one.id === playerId)!
    api.has.match = matchWith([...api.has.match.events, goalOf(0, player, { id })], { undoableEventId: id })
    api.handlers[ROUTES.events.replace("POST", "PUT") + `/${id}/assist`] = () => {
      api.has.match = matchWith([goalOf(0, player, { id, relatedPlayerId: KEEPER.id })], { undoableEventId: id })
      return Response.json(api.has.match)
    }
    return Response.json(api.has.match)
  }
  api.handlers[ROUTES.undo] = () => {
    api.has.match = matchWith([], { voidedEventIds: api.has.match.events.map(({ id }) => id) })
    return Response.json(api.has.match)
  }
}

async function openAndScore(name: string) {
  const api = await openMatch(matchWith([]))
  takeEverything(api)
  settle()
  fireEvent.click(button(`Marcar gol de ${name}`))
  await screen.findByText(`Gol de ${name} registrado`)
  settle()
  return api
}

const asksAssist = () => screen.queryByRole("dialog", { name: "Assistência de?" }) !== null
async function skipAssist() {
  fireEvent.click(button("Sem assistência"))
  await waitFor(() => expect(asksAssist()).toBe(false))
  settle()
}

describe("the notice of what was just recorded", () => {
  const signedOut = () => refusal(401, "unauthenticated", "Entre para continuar.")

  test.each<[string, (api: OpenedMatch) => unknown, RegExp]>([
    ["another account signed in", (api) => signInOnAnotherTab({ ...api, ...auth }), /^Outra conta entrou neste navegador\./],
    [
      "another account signed in, whose groups could not be read",
      async (api) => {
        await signInOnAnotherTab({ ...api, ...auth })
        api.handlers["GET /groups"] = () => refusal(429, "rate_limited", "Muitas tentativas.")
      },
      /^Outra conta entrou neste navegador\./,
    ],
    ["the session is over", (api) => (api.handlers[ROUTES.events] = signedOut), /^1 lance para enviar\. Sua sessão acabou/],
  ])("gives way to the one that tells that %s", async (_, change, text) => {
    const api = await openMatch(matchWith([]))
    settle()
    await change(api)
    fireEvent.click(button("Marcar gol de Ana"))
    expect(await screen.findByText("Gol de Ana registrado")).toBeDefined()

    expect(await screen.findByText(text)).toBeDefined()
    await waitFor(() => expect(screen.queryByText(/registrado/)).toBeNull())
    expect(undoButton()).toBeNull()
  })

  test("that an undo waits for the session does not say that it is done", async () => {
    const api = await openAndScore("Ana")
    api.handlers[ROUTES.undo] = signedOut
    fireEvent.click(undoButton()!)
    expect(await screen.findByText(/desfeito/)).toBeDefined()

    expect(await screen.findByText(/^1 lance para enviar\. Sua sessão acabou/)).toBeDefined()
    await waitFor(() => expect(screen.queryByText(/desfeito/)).toBeNull())
  })

  test("undoes the goal without asking, and says so", async () => {
    const api = await openAndScore("Ana")
    await skipAssist()
    const undo = undoButton()!
    fireEvent.click(undo)
    fireEvent.click(undo)

    scoreIs(0, 0)
    expect(await screen.findByText("Gol de Ana desfeito.")).toBeDefined()
    await waitFor(() => expect(undoes(api)).toHaveLength(1))
    await refreshed(api)
    scoreIs(0, 0)
    expect(undoes(api)).toHaveLength(1)
  })

  test.each([
    ["Gol contra", "Ana", [], "Gol contra de Ana registrado", "Gol contra de Ana desfeito."],
    ["Pênalti", "Caio", ["Defendido"], "Pênalti de Caio defendido", "Pênalti de Caio desfeito."],
  ])("undoes what came from \"%s\" too", async (action, name, results, recorded, undone) => {
    const api = await openMatch(matchWith([]))
    api.handlers[ROUTES.events] = () => later().response
    settle()
    fireEvent.click(button(action))
    const sheet = within(await screen.findByRole("dialog"))
    settle()
    fireEvent.click(await sheet.findByRole("button", { name }))
    settle()
    for (const result of results) fireEvent.click(await sheet.findByRole("button", { name: result }))
    await screen.findByText(recorded)
    settle()
    fireEvent.click(screen.getByRole("button", { name: "Desfazer", hidden: true }))

    expect(await screen.findByText(undone)).toBeDefined()
    scoreIs(0, 0)
  })

  describe("with every timer moved by the test", () => {
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

    beforeEach(async () => {
      vi.useFakeTimers({ now: Date.UTC(2031, 0) })
      takeEverything(startMatch(matchWith([])))
      await pass(500)
      fireEvent.click(button("Marcar gol de Ana"))
      await pass(500)
    })

    test("offers it for 5 s once the question about the assist is gone", async () => {
      await pass(4600)
      expect(asksAssist()).toBe(false)
      await pass(4600)
      expect(screen.getAllByRole("button", { name: "Desfazer" })).toHaveLength(1)
      await pass(1500)

      expect(undoButton()).toBeNull()
    })

    test("still offers it once the assist is chosen", async () => {
      fireEvent.click(button(/Marcão$/))
      await pass(500)
      expect(screen.getByText("Gol de Ana, assistência de Marcão")).toBeDefined()
      expect(screen.getAllByRole("button", { name: "Desfazer" })).toHaveLength(1)
      fireEvent.click(undoButton()!)
      await pass(500)

      scoreIs(0, 0)
      expect(screen.getByText("Gol de Ana desfeito.")).toBeDefined()
    })
  })

  test("goes away when the event cannot be undone any more", async () => {
    const api = await openAndScore("Ana")
    await skipAssist()
    expect(undoButton()).not.toBeNull()
    await changeElsewhere(api, matchWith([], { voidedEventIds: api.has.match.events.map(({ id }) => id) }))
    await waitFor(() => scoreIs(0, 0))

    await waitFor(() => expect(undoButton()).toBeNull())
  })
})

test("a goal undone on another device takes its question with it", async () => {
  const api = await openAndScore("Ana")
  expect(asksAssist()).toBe(true)
  await changeElsewhere(api, matchWith([], { voidedEventIds: api.has.match.events.map(({ id }) => id) }))

  await waitFor(() => expect(asksAssist()).toBe(false))
  await waitFor(() => expect(undoButton()).toBeNull())
})

describe("\"Desfazer último\"", () => {
  const ask = async () => {
    fireEvent.click(button("Desfazer último"))
    const question = within(await screen.findByRole("alertdialog"))
    settle()
    return question
  }

  test.each<[MatchEvent, string, string, string]>([
    [last, "Desfazer o gol de Ana?", "O placar volta para 0 × 0.", "Gol de Ana desfeito."],
    [goalOf(1, CAIO, { isPenalty: true }), "Desfazer o gol de pênalti de Caio?", "O placar volta para 0 × 0.", "Gol de pênalti de Caio desfeito."],
    [
      { ...goalOf(1, ANA), type: "own_goal", relatedPlayerId: null },
      "Desfazer o gol contra de Ana?",
      "O placar volta para 0 × 0.",
      "Gol contra de Ana desfeito.",
    ],
    [
      { ...goalOf(1, ANA), type: "missed_penalty", result: "saved" },
      "Desfazer o pênalti de Ana?",
      "O placar continua 0 × 0.",
      "Pênalti de Ana desfeito.",
    ],
  ])("after opening the match again, says what goes and undoes it (%#)", async (event, title, outcome, notice) => {
    const api = await openMatch(withLast(event))
    api.handlers[ROUTES.undo] = () => Response.json((api.has.match = undone(event)))
    const undo = button("Desfazer último")
    undo.focus()
    const question = await ask()
    expect(screen.getByRole("alertdialog", { name: title })).toBeDefined()
    expect(question.getByText(outcome)).toBeDefined()
    fireEvent.click(question.getByRole("button", { name: "Desfazer" }))

    scoreIs(0, 0)
    expect(await screen.findByText(notice)).toBeDefined()
    await waitFor(() => expect(document.activeElement).toBe(undo))
    expect(undo.getAttribute("aria-disabled")).toBe("true")
    await waitFor(() => expect(undoes(api)).toHaveLength(1))
  })

  test("is off with nothing of the person to undo", async () => {
    await openMatch(matchWith([last]))
    const undo = button("Desfazer último")
    expect(undo.getAttribute("aria-disabled")).toBe("true")
    fireEvent.click(undo)

    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("does not undo another event that took the place of the one that was asked", async () => {
    const api = await openMatch(withLast())
    const question = await ask()
    await changeElsewhere(api, matchWith([last, goalOf(2, CAIO)], { undoableEventId: idOf(2) }))

    expect(await question.findByText("Esse não é mais o seu último lance.")).toBeDefined()
    expect(screen.getByRole("alertdialog", { name: "Desfazer o gol de Ana?" })).toBeDefined()
    fireEvent.click(question.getByRole("button", { name: "Desfazer" }))
    await refreshed(api)
    expect(api.writes()).toEqual([])
    scoreIs(1, 1)
  })

  test.each([
    ["changed by the admin", () => Response.json(undone(last)), "Esse lance já foi mexido pelo admin."],
    ["not the last one", () => Response.json(withLast()), "Gol de Ana não foi desfeito. Esse não é mais o seu último lance."],
    ["refused, with no way to know why", lost, "Gol de Ana não foi desfeito. Esse não é mais o seu último lance."],
    ["of a match that is gone", () => refusal(404, "not_found", "Não encontramos."), "Gol de Ana não foi desfeito. Esse não é mais o seu último lance."],
  ])("one that turns out to be %s says so", async (_, readAgain, text) => {
    const api = await openMatch(withLast())
    api.handlers[ROUTES.undo] = () => {
      api.handlers[ROUTES.match] = readAgain
      return refusal(409, "not_last_event", "Esse não é mais o seu último lance.")
    }
    fireEvent.click((await ask()).getByRole("button", { name: "Desfazer" }))

    expect((await screen.findByRole("alert")).textContent).toBe(text)
  })

  describe("of an injury whose place somebody else took", () => {
    const { a, b } = matchWith([]).teams
    const bento = { ...identityOf("Bento"), role: "outfield" as const }
    const injury: MatchEvent = {
      type: "injury",
      id: idOf(3),
      minuteS: 60,
      teamId: a.id,
      playerId: ANA.id,
      relatedPlayerId: null,
      recordedByMe: true,
    }
    const stay = { teamId: a.id, role: "outfield", enteredAtS: 0, leftAtS: null } as const
    const participations: Match["participations"] = [
      { ...stay, playerId: KEEPER.id, role: "goalkeeper" },
      { ...stay, playerId: ANA.id, leftAtS: 60 },
      { ...stay, playerId: CAIO.id, teamId: b.id },
    ]
    const hurt = () =>
      matchWith([injury], { undoableEventId: injury.id, teams: { a: { ...a, players: [KEEPER] }, b }, participations })
    const taken = (fields: Partial<Match>) => ({
      ...hurt(),
      teams: { a: { ...a, players: [KEEPER, bento] }, b },
      people: [...hurt().people, bento],
      participations: [...participations, { ...stay, playerId: bento.id, enteredAtS: 60 }],
      ...fields,
    })

    test.each<[string, Partial<Match>, string]>([
      ["says so", {}, "Lesão de Ana não foi desfeita. A vaga já foi ocupada."],
      [
        "says that the admin changed it, when that is why",
        { events: [], voidedEventIds: [injury.id], undoableEventId: null },
        "Esse lance já foi mexido pelo admin.",
      ],
    ])("%s, and shows who is there", async (_, fields, text) => {
      const api = await openMatch(hurt())
      api.handlers[ROUTES.undo] = () => {
        api.has.match = taken(fields)
        return refusal(409, "place_taken", "A vaga já foi ocupada.")
      }
      fireEvent.click((await ask()).getByRole("button", { name: "Desfazer" }))

      expect((await screen.findByRole("alert")).textContent).toBe(text)
      expect(button("Marcar gol de Bento")).toBeDefined()
    })
  })

  test("is not taken as of somebody else that signed in on another tab", async () => {
    const api = await openMatch(withLast())
    const question = await ask()
    await signInOnAnotherTab({ ...api, ...auth })
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    fireEvent.click(question.getByRole("button", { name: "Desfazer" }))

    await expectChangeNotice()
    expect(api.writes()).toMatchObject([{ sender: ACCOUNT.user.id }])
  })
})
