import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { CorrectEventRequest, LateGoalRequest, MatchEvent } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, OTHER_SESSION, signInOnAnotherTab } from "../../access/test-support"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { leaveSlowly } from "../../forms/testing"
import { refusal } from "../../players/test-support"
import { later } from "../../sessions/test-support"
import {
  button,
  changeElsewhere,
  ENDED,
  goalOf,
  idOf,
  matchWith,
  openMatch,
  PLACE,
  PLAYERS,
  ROUTES,
  scoreIs,
  SESSION,
  type OpenedMatch,
} from "./testing"

const { KEEPER, ANA, CAIO } = PLAYERS
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams("tab=timeline"),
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
const goal = goalOf(1, ANA, { relatedPlayerId: KEEPER.id })
const GOAL_ROW = "Corrigir lance: Gol de Ana · assist. Marcão"
const CORRECT = ROUTES.correct(goal.id)
const DELETE = ROUTES.delete(goal.id)
const rows = () =>
  within(screen.getByRole("group", { name: "Lances da partida", hidden: true }))
    .getAllByRole("listitem", { hidden: true })
    .map(({ textContent }) => textContent)
const lost = () => Promise.reject(new TypeError("Failed to fetch"))
const refreshed = (api: OpenedMatch) => waitFor(() => expect(api.queryClient.isFetching() + api.queryClient.isMutating()).toBe(0))
const saved = (text: string) => screen.findByText(text)
const bodies = <Body,>(api: OpenedMatch) => api.writes().map(({ body }) => body as Body)

async function openSheet(row: string) {
  const opener = await screen.findByRole("button", { name: row })
  opener.focus()
  fireEvent.click(opener)
  await screen.findByRole("dialog")
  settle()
}

async function press(name: string) {
  fireEvent.click(await screen.findByRole("button", { name }))
  settle()
}

const chooseAuthor = async (name: string) => {
  await press("AutorAna")
  await press(name)
}

/** The API corrects the goal, and keeps its minute. */
function takeCorrection(api: OpenedMatch, corrected: (id: string) => MatchEvent) {
  api.handlers[CORRECT] = ({ body }) => {
    const { clientEventId } = body as CorrectEventRequest
    api.has.match = matchWith([corrected(clientEventId)], { ...ENDED, voidedEventIds: [goal.id] })
    return Response.json(api.has.match)
  }
}

describe("correcting an event", () => {
  test("changes the author of a match that is over, and reads the game again for the table", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    takeCorrection(api, (id) => goalOf(0, CAIO, { id }))
    const readsBefore = api.reads().filter(({ route }) => route === ROUTES.session).length
    await openSheet(GOAL_ROW)
    expect(button("Salvar").hasAttribute("disabled")).toBe(true)
    await chooseAuthor("Caio")
    expect(button("AssistênciaSem assistência")).toBeDefined()
    fireEvent.click(button("Salvar"))

    await saved("Lance corrigido. Placar recalculado.")
    scoreIs(0, 1)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(bodies<CorrectEventRequest>(api)).toEqual([
      { type: "goal", playerId: CAIO.id, isPenalty: false, assistPlayerId: null, clientEventId: expect.any(String) as string },
    ])
    await refreshed(api)
    expect(api.reads().filter(({ route }) => route === ROUTES.session).length).toBeGreaterThan(readsBefore)
    expect(document.activeElement?.closest("[aria-label='Lances da partida']")).not.toBeNull()
  })

  test("changes the assist and the kind, and only a goal asks for an assist", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    takeCorrection(api, (id) => ({ ...goal, id, type: "own_goal", relatedPlayerId: null }))
    await openSheet(GOAL_ROW)
    await press("AssistênciaMarcão")
    await press("Sem assistência")
    expect(button("AssistênciaSem assistência")).toBeDefined()
    fireEvent.click(button("Gol contra"))
    expect(screen.queryByRole("button", { name: /^Assistência/ })).toBeNull()
    fireEvent.click(button("Salvar"))

    await saved("Lance corrigido. Placar recalculado.")
    expect(bodies(api)).toMatchObject([{ type: "own_goal", playerId: ANA.id }])
  })

  test("a missed penalty changes among the results of a penalty", async () => {
    const missed: MatchEvent = { ...goalOf(1, CAIO), type: "missed_penalty", result: "off_target" }
    const api = await openMatch(matchWith([missed], ENDED))
    takeCorrection(api, (id) => goalOf(0, CAIO, { id, isPenalty: true }))
    await openSheet("Corrigir lance: Pênalti de Caio pra fora")
    const results = within(screen.getByRole("group", { name: "Deu o quê?" })).getAllByRole("button")
    expect(results.map(({ textContent }) => textContent)).toEqual(["Gol", "Defendido", "Pra fora"])
    fireEvent.click(results[0]!)
    fireEvent.click(button("Salvar"))

    await saved("Lance corrigido. Placar recalculado.")
    expect(bodies(api)).toMatchObject([{ type: "goal", playerId: CAIO.id, isPenalty: true, assistPlayerId: null }])
  })

  test("without an answer, tries again with the same identity", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[CORRECT] = lost
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    fireEvent.click(button("Salvar"))
    await screen.findByText("Sem conexão. Tenta de novo em instantes.")
    await refreshed(api)
    takeCorrection(api, (id) => goalOf(0, CAIO, { id }))
    fireEvent.click(button("Salvar"))
    await saved("Lance corrigido. Placar recalculado.")

    const [first, second] = bodies<CorrectEventRequest>(api)
    expect(second).toEqual(first)
  })

  test("with the answer lost after it worked, finds out by itself", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[CORRECT] = ({ body }) => {
      api.has.match = matchWith([goalOf(0, CAIO, { id: (body as CorrectEventRequest).clientEventId })], { ...ENDED, voidedEventIds: [goal.id] })
      return lost()
    }
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    fireEvent.click(button("Salvar"))

    await saved("Lance corrigido. Placar recalculado.")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.queryByText(/mexido em outro aparelho/)).toBeNull()
  })

  test.each([
    ["another correction", async () => {
      await press("AutorCaio")
      await press("Marcão")
      fireEvent.click(button("Salvar"))
    }],
    ["the deletion", async () => {
      fireEvent.click(button("Excluir lance"))
      const question = within(await screen.findByRole("alertdialog"))
      settle()
      fireEvent.click(question.getByRole("button", { name: "Excluir lance" }))
    }],
  ])("with the answer lost after it worked, %s is told that it did", async (_, askAgain) => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[CORRECT] = ({ body }) => {
      api.has.match = matchWith([goalOf(0, CAIO, { id: (body as CorrectEventRequest).clientEventId })], { ...ENDED, voidedEventIds: [goal.id] })
      api.handlers[ROUTES.match] = lost
      return lost()
    }
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    fireEvent.click(button("Salvar"))
    await screen.findByText("Sem conexão. Tenta de novo em instantes.")
    api.handlers[ROUTES.match] = () => Response.json(api.has.match)
    await askAgain()

    expect(await screen.findAllByText(/^O envio anterior deu certo/)).not.toHaveLength(0)
    expect(screen.queryByText(/mexido em outro aparelho/)).toBeNull()
    expect(api.writes()).toHaveLength(1)
  })

  test("a refusal of the API stays in the sheet, with its words", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[CORRECT] = () => {
      api.has.session = { ...SESSION, status: "closed" }
      return refusal(409, "session_closed", "A sessão já foi encerrada.")
    }
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    fireEvent.click(button("Salvar"))

    expect(await screen.findByText("A sessão já foi encerrada.")).toBeDefined()
    await refreshed(api)
    expect(screen.getByRole("dialog", { name: "Corrigir lance" })).toBeDefined()
  })
})

describe("an event that another device changed with the sheet open", () => {
  const TEXT = /^Esse lance já foi mexido em outro aparelho/

  test("is told at once, and nobody saves over it", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    await changeElsewhere(api, matchWith([], { ...ENDED, voidedEventIds: [goal.id] }))

    expect(await screen.findByText(TEXT)).toBeDefined()
    expect(button("Salvar").hasAttribute("disabled")).toBe(true)
    expect(button("Excluir lance").hasAttribute("disabled")).toBe(true)
  })

  test("is found out right before saving, when the news did not get here", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    api.has.match = matchWith([{ ...goal, relatedPlayerId: null } as MatchEvent], ENDED)
    fireEvent.click(button("Salvar"))

    expect(await screen.findByText(TEXT)).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("between the reading and the answer, is told even when the match cannot be read again", async () => {
    const alone = { ...goal, relatedPlayerId: null } as MatchEvent
    const api = await openMatch(matchWith([alone], ENDED))
    api.handlers[CORRECT] = () => {
      api.handlers[ROUTES.match] = lost
      return refusal(409, "assist_not_allowed", "Esse lance não tem assistência.")
    }
    await openSheet("Corrigir lance: Gol de Ana")
    await press("AutorAna")
    await press("Marcão")
    fireEvent.click(button("Salvar"))

    expect(await screen.findByText(TEXT)).toBeDefined()
    expect(bodies(api)[0]).not.toHaveProperty("assistPlayerId")
  })
})

describe("deleting an event", () => {
  const askToDelete = async () => {
    await openSheet(GOAL_ROW)
    fireEvent.click(button("Excluir lance"))
    const question = within(await screen.findByRole("alertdialog", { name: "Excluir o gol de Ana?" }))
    settle()
    return question
  }

  test("asks before, and takes it out of the score", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[DELETE] = () => Response.json((api.has.match = matchWith([], { ...ENDED, voidedEventIds: [goal.id] })))
    const question = await askToDelete()
    expect(question.getByText("O placar e as estatísticas são recalculados.")).toBeDefined()
    fireEvent.click(question.getByRole("button", { name: "Excluir lance" }))

    await saved("Lance excluído. Placar recalculado.")
    scoreIs(0, 0)
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.queryByRole("alertdialog")).toBeNull()
    await waitFor(() => expect(document.activeElement?.closest("[aria-label='Lances da partida']")).not.toBeNull())
  })

  test("canceled, goes back to the sheet and deletes nothing", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    fireEvent.click((await askToDelete()).getByRole("button", { name: "Cancelar" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())

    expect(screen.getByRole("dialog", { name: "Corrigir lance" })).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("canceled, deletes nothing while the question is on its way out", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[DELETE] = () => Response.json(api.has.match)
    const question = await askToDelete()
    const confirm = question.getByRole("button", { name: "Excluir lance" })
    leaveSlowly()
    fireEvent.click(question.getByRole("button", { name: "Cancelar" }))
    fireEvent.click(confirm)
    await refreshed(api)

    expect(api.writes()).toEqual([])
  })

  test("a failure is told in the question", async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    api.handlers[DELETE] = lost
    const question = await askToDelete()
    fireEvent.click(question.getByRole("button", { name: "Excluir lance" }))

    expect(await question.findByText("Sem conexão. Tenta de novo em instantes.")).toBeDefined()
  })
})

describe("a goal that nobody recorded", () => {
  const LATE = "Adicionar gol esquecido"
  const openLate = async (events: MatchEvent[] = []) => {
    const api = await openMatch(matchWith(events, ENDED))
    await openSheet(LATE)
    await press("Ana")
    return api
  }

  test("of who had nobody to give the pass asks only whether there was one, and not by the second tap", async () => {
    await openMatch(matchWith([], ENDED))
    await openSheet(LATE)
    await press("Caio")
    fireEvent.click(button("AssistênciaSem assistência"))
    const sheet = within(await screen.findByRole("dialog", { name: "Assistência de?" }))
    const names = sheet.getAllByRole("button").map(({ textContent }) => textContent)
    fireEvent.click(button("Sem assistência"))

    expect(names.filter((name) => name !== "Fechar")).toEqual(["Sem assistência", "Voltar"])
    expect(sheet.queryByText("Não tem ninguém em campo.")).toBeNull()
    expect(button("Voltar")).toBeDefined()
    settle()
    fireEvent.click(button("Sem assistência"))
    expect(button("Salvar")).toBeDefined()
  })

  test("has its author, assist and minute, which goes in seconds", async () => {
    const api = await openLate()
    api.handlers[ROUTES.late] = ({ body }) => {
      const { clientEventId: id, minuteS = null } = body as LateGoalRequest
      return Response.json((api.has.match = matchWith([goalOf(0, ANA, { id, minuteS, relatedPlayerId: KEEPER.id })], ENDED)))
    }
    await press("AssistênciaSem assistência")
    await press("Marcão")
    fireEvent.change(screen.getByRole("textbox", { name: "Minuto (opcional)" }), { target: { value: "2" } })
    fireEvent.click(button("Salvar"))

    await saved("Gol de Ana registrado")
    expect(bodies(api)).toMatchObject([
      { playerId: ANA.id, assistPlayerId: KEEPER.id, isPenalty: false, isOwnGoal: false, minuteS: 60 },
    ])
    expect(rows()).toEqual([expect.stringContaining("2'Gol de Ana · assist. Marcão")])
    await waitFor(() => expect(document.activeElement).toBe(button(LATE)))
  })

  test("without a minute, is the last of the timeline", async () => {
    const api = await openLate([goalOf(1, CAIO, { minuteS: 0 })])
    api.handlers[ROUTES.late] = ({ body }) => {
      const { clientEventId: id } = body as LateGoalRequest
      return Response.json((api.has.match = matchWith([...api.has.match.events, goalOf(0, ANA, { id, minuteS: null })], ENDED)))
    }
    fireEvent.click(button("Salvar"))
    await saved("Gol de Ana registrado")

    expect(bodies(api)[0]).not.toHaveProperty("minuteS")
    await waitFor(() => expect(rows()).toEqual([
      expect.stringContaining("1'Gol de Caio"),
      expect.stringContaining("sem minutoGol de Ana"),
    ]))
  })

  test("beyond what was played, says so in the field", async () => {
    const api = await openLate()
    const TOO_LATE = "O minuto não pode passar do tempo jogado."
    api.handlers[ROUTES.late] = () =>
      Response.json({ code: "validation_failed", message: "Confira os campos.", details: { fields: { minuteS: [TOO_LATE] } } }, { status: 400 })
    fireEvent.change(screen.getByRole("textbox", { name: "Minuto (opcional)" }), { target: { value: "40" } })
    fireEvent.click(button("Salvar"))

    expect(await screen.findByRole("textbox", { name: "Minuto (opcional)", description: TOO_LATE })).toBeDefined()
    expect(screen.queryByText("Confira os campos.")).toBeNull()
  })

  test("that got no answer keeps its identity after the sheet closes, and is not added twice", async () => {
    const api = await openLate()
    api.handlers[ROUTES.late] = lost
    fireEvent.click(button("Salvar"))
    await screen.findByText("Sem conexão. Tenta de novo em instantes.")
    await refreshed(api)
    fireEvent.click(button("Fechar"))
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await openSheet(LATE)
    await press("Ana")
    fireEvent.click(button("Salvar"))
    await waitFor(() => expect(api.writes()).toHaveLength(2))

    const [first, second] = bodies<LateGoalRequest>(api)
    expect(second).toEqual(first)
  })

  test("changed after a try that worked without an answer, does not go in as another one", async () => {
    const api = await openLate()
    api.handlers[ROUTES.late] = lost
    fireEvent.click(button("Salvar"))
    await screen.findByText("Sem conexão. Tenta de novo em instantes.")
    await refreshed(api)
    const [{ clientEventId: id }] = bodies<LateGoalRequest>(api) as [LateGoalRequest]
    api.has.match = matchWith([goalOf(0, ANA, { id, minuteS: null })], ENDED)
    fireEvent.click(button("Gol contra"))
    fireEvent.click(button("Salvar"))
    await refreshed(api)

    expect(api.writes()).toHaveLength(1)
    expect(await screen.findByText(/^O envio anterior deu certo/)).toBeDefined()
  })
})

describe("who corrects, and when", () => {
  test.each([
    ["the moderator", { role: "moderator" }],
    ["a player", { role: "player" }],
    ["the admin, once the session is over", { role: "admin", session: { ...SESSION, status: "closed" } }],
  ] as const)("not %s", async (_, reader) => {
    await openMatch(matchWith([goal], ENDED), reader)

    expect(await screen.findByText("Gol de Ana · assist. Marcão")).toBeDefined()
    expect(screen.queryByRole("button", { name: /Corrigir lance|esquecido/ })).toBeNull()
  })

  test("during the match too, but then no goal was forgotten yet", async () => {
    await openMatch(matchWith([goal]))

    expect(await screen.findByRole("button", { name: GOAL_ROW })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Adicionar gol esquecido" })).toBeNull()
  })

  test("an event that the server does not have yet does not open", async () => {
    const api = await openMatch(matchWith([goalOf(1, ANA)]))
    const { response } = later()
    api.handlers[`PUT ${ROUTES.match.slice(4)}/events/${idOf(1)}/assist`] = () => response
    await screen.findByRole("button", { name: "Corrigir lance: Gol de Ana" })
    fireEvent.click(button("Completar assistência: Gol de Ana"))
    fireEvent.click(await screen.findByRole("button", { name: "Marcão" }))
    settle()
    await waitFor(() => expect(screen.getByRole("group", { name: "Assistência de?" })).toBeDefined())
    fireEvent.click(button("Marcão"))

    expect(await screen.findByText("Gol de Ana · assist. Marcão")).toBeDefined()
    expect(screen.queryByRole("button", { name: /^Corrigir lance/, hidden: true })).toBeNull()
  })
})

describe("the account that signs", () => {
  const openAndChange = async () => {
    const api = await openMatch(matchWith([goal], ENDED))
    await openSheet(GOAL_ROW)
    await chooseAuthor("Caio")
    return api
  }

  test("of somebody from outside the group neither reads nor saves", async () => {
    const api = await openAndChange()
    await signInOnAnotherTab({ ...api, ...auth })
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    const reads = api.reads().filter(({ route }) => route === ROUTES.match).length
    fireEvent.click(button("Salvar"))

    await expectChangeNotice("O lance não foi corrigido.")
    expect(api.writes()).toEqual([])
    expect(api.reads().filter(({ route }) => route === ROUTES.match)).toHaveLength(reads)
  })

  test("that changes while the match is read again saves nothing", async () => {
    const api = await openAndChange()
    const { response, answer } = later()
    api.handlers[ROUTES.match] = () => response
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    const reads = () => api.reads().filter(({ route }) => route === ROUTES.match).length
    const before = reads()
    fireEvent.click(button("Salvar"))
    await waitFor(() => expect(reads()).toBe(before + 1))
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    await act(async () => answer(Response.json(api.has.match)))

    await screen.findByText("Outra conta entrou neste navegador. O lance não foi corrigido.")
    expect(api.writes()).toEqual([])
  })
})
