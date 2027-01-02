import { cleanup, fireEvent, renderHook, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { GroupRole, Match } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { received } from "../../../lib/device-clock"
import { expectChangeNotice, signInOnAnotherTab } from "../../access/test-support"
import { leaveSlowly } from "../../forms/testing"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { refusal } from "../../players/test-support"
import { button, changeElsewhere, ENDED, goalOf, matchWith, openMatch, PLACE, PLAYERS, ROUTES, startMatch, type OpenedMatch } from "./testing"
import { useMatchEnd } from "./use-match-end"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
const navigation = { ...PLACE, push: vi.fn(), replace: vi.fn(), back: vi.fn() }
const address = { search: "" }
vi.mock("next/navigation", () => ({
  useParams: () => navigation,
  useRouter: () => navigation,
  useSearchParams: () => new URLSearchParams(address.search),
  useSelectedLayoutSegments: () => ["sessions", PLACE.sessionId, "matches", PLACE.matchId],
}))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2031, 0), toFake: ["Date", "performance"] })
  auth.getSession.mockResolvedValue({ data: ACCOUNT, error: null })
  vi.stubGlobal("scrollTo", vi.fn())
  address.search = ""
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const TIEBREAK = ROUTES.events.replace("/events", "/tiebreak")
const NEXT = `/g/${PLACE.slug}/sessions/${PLACE.sessionId}/next`
const QUESTION = "Deu empate. Quem fica?"
const red = matchWith([]).teams.b
const byPedro = { name: "Pedro", isMe: false }
const byMe = { name: "Ana", isMe: true }
const LATER_END = "2026-11-10T23:09:00.000Z"

const playing = (fields: Partial<Match> = {}) => matchWith([], fields)
const tied = (fields: Partial<Match> = {}) =>
  matchWith([], { number: 1, status: "awaiting_tiebreak", endedAt: ENDED.endedAt, endedBy: byPedro, canReopen: true, ...fields })
const finished = (fields: Partial<Match> = {}) => matchWith([], { ...ENDED, endedBy: byPedro, ...fields })
const chosen = () => finished({ number: 1, advancingTeamId: red.id })

const settle = () => vi.advanceTimersByTime(500)
const idle = (api: OpenedMatch) => waitFor(() => expect(api.queryClient.isFetching() + api.queryClient.isMutating()).toBe(0))
const question = () => screen.queryByRole("dialog", { name: QUESTION })
const lost = () => Promise.reject(new TypeError("Failed to fetch"))

async function openTied(role: GroupRole = "admin", match = tied()) {
  const api = startMatch(match, { role })
  await screen.findByRole("dialog", { name: QUESTION })
  await idle(api)
  settle()
  return api
}

/** The API answers the request and has the same match from then on. */
function answerWith(api: OpenedMatch, match: Match) {
  api.handlers[TIEBREAK] = () => {
    api.has.match = match
    return Response.json(match)
  }
}

function refuseWith(api: OpenedMatch, code: string, message: string, now: Match) {
  api.handlers[TIEBREAK] = () => {
    api.has.match = now
    return refusal(409, code, message)
  }
}

describe("a first match that ended in a draw", () => {
  test.each(["admin", "moderator"] as const)("the %s chooses who stays, and goes to the next match", async (role) => {
    const api = await openTied(role)
    answerWith(api, chosen())
    expect(button("Confirmar").getAttribute("disabled")).not.toBeNull()

    fireEvent.click(button("Time Vermelho"))
    expect(screen.getByTitle("Sua escolha")).toBeDefined()
    fireEvent.click(button("Confirmar"))
    fireEvent.click(button("Confirmar"))

    await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
    expect(api.writes()).toEqual([{ route: TIEBREAK, sender: ACCOUNT.user.id, body: { action: "advance", teamId: red.id, endedAt: ENDED.endedAt } }])
    expect(screen.queryByText(/foi encerrada/)).toBeNull()
  })

  test("canceling goes on from the time of the end", async () => {
    const api = await openTied()
    vi.advanceTimersByTime(60_000)
    const pause = { clientEventId: PLACE.matchId, pausedAt: ENDED.endedAt, resumedAt: "2026-11-10T23:05:00.000Z" }
    answerWith(api, playing({ number: 1, serverNow: "2026-11-10T23:05:00.000Z", pauses: [pause] }))
    fireEvent.click(button("Cancelar"))

    await waitFor(() => expect(question()).toBeNull())
    expect(screen.getByRole("timer").textContent).toBe("07:01")
    expect(button("Marcar gol de Ana")).toBeDefined()
    expect(api.writes()).toEqual([{ route: TIEBREAK, sender: ACCOUNT.user.id, body: { action: "cancel", endedAt: ENDED.endedAt } }])
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("the button that went back to the match stays while the question leaves", async () => {
    const api = await openTied()
    const finish = leaveSlowly()
    answerWith(api, playing({ number: 1 }))
    fireEvent.click(button("Cancelar"))

    await waitFor(() => expect(document.querySelector("[data-slot=dialog-content][data-closed]")).not.toBeNull())
    expect(screen.getByRole("button", { name: "Cancelar", hidden: true })).toBeDefined()
    finish()
    await waitFor(() => expect(question()).toBeNull())
  })

  test("takes nothing from the second tap of who has just ended it, nor closes without an answer", async () => {
    const api = startMatch(tied())
    const dialog = await screen.findByRole("dialog", { name: QUESTION })
    fireEvent.click(button("Cancelar"))
    settle()
    fireEvent.keyDown(dialog, { key: "Escape" })
    await idle(api)

    expect(question()).not.toBeNull()
    expect(api.writes()).toEqual([])
  })

  test("asks whoever ended it, who stays on the match until then", async () => {
    const api = await openMatch(playing({ number: 1, serverNow: "2026-11-10T23:12:00.000Z" }))
    api.handlers[ROUTES.events.replace("/events", "/finish")] = () => {
      api.has.match = tied({ endedBy: byMe, endedAt: "2026-11-10T23:12:00.000Z", serverNow: "2026-11-10T23:12:01.000Z" })
      return Response.json(api.has.match)
    }
    fireEvent.click(button("Encerrar partida"))
    fireEvent.click(await screen.findByRole("button", { name: "Encerrar partida" }))
    const dialog = await screen.findByRole("dialog", { name: QUESTION })

    await waitFor(() => expect(window.scrollTo).toHaveBeenCalled())
    await idle(api)
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true))
    expect(navigation.replace).not.toHaveBeenCalled()
    expect(screen.queryByText(/foi encerrada/)).toBeNull()
  })

  test.each([
    ["chose", "Outra pessoa já escolheu quem fica.", chosen, [[NEXT]]],
    ["went back to the match", "Outra pessoa já voltou para a partida.", () => playing({ number: 1 }), []],
    ["undid the draw", "O placar mudou, e a partida já não está empatada.", finished, [[NEXT]]],
  ])("tells that somebody else already %s", async (_, text, now, leads) => {
    const api = await openTied()
    refuseWith(api, "not_awaiting_tiebreak", "Essa partida não está esperando desempate.", now())
    fireEvent.click(button("Time Amarelo"))
    fireEvent.click(button("Confirmar"))

    expect(await screen.findByText(text)).toBeDefined()
    await waitFor(() => expect(question()).toBeNull())
    await idle(api)
    expect(navigation.replace.mock.calls).toEqual(leads)
  })

  test("the notice of another end does not come back with the next one", async () => {
    const api = await openTied()
    const text = "A partida foi encerrada de novo. Confira antes de continuar."
    refuseWith(api, "match_end_changed", text, tied({ endedAt: LATER_END }))
    fireEvent.click(button("Cancelar"))
    await screen.findByText(text)
    await idle(api)
    await changeElsewhere(api, playing({ number: 1 }))
    await waitFor(() => expect(question()).toBeNull())
    await changeElsewhere(api, tied({ endedAt: "2026-11-10T23:11:00.000Z" }))

    await waitFor(() => expect(question()).not.toBeNull())
    expect(screen.queryByText(text)).toBeNull()
  })

  test("another end that could not be read is told, until the match goes on", async () => {
    const api = await openTied()
    const text = "A partida foi encerrada de novo. Confira antes de continuar."
    const readMatch = api.handlers[ROUTES.match]!
    refuseWith(api, "match_end_changed", text, tied({ endedAt: LATER_END }))
    api.handlers[ROUTES.match] = lost
    fireEvent.click(button("Cancelar"))
    await screen.findByText(text)
    api.handlers[ROUTES.match] = readMatch
    await changeElsewhere(api, playing({ number: 1 }))

    await waitFor(() => expect(question()).toBeNull())
    expect(button("Marcar gol de Ana")).toBeDefined()
    await changeElsewhere(api, tied({ endedAt: LATER_END }))
    await waitFor(() => expect(question()).not.toBeNull())
    expect(screen.queryByText(text)).toBeNull()
  })

  test("what may have been chosen from here is not told as chosen by somebody else", async () => {
    const api = await openTied()
    api.handlers[TIEBREAK] = lost
    fireEvent.click(button("Time Vermelho"))
    fireEvent.click(button("Confirmar"))
    await screen.findByRole("alert")
    await idle(api)
    refuseWith(api, "not_awaiting_tiebreak", "Essa partida não está esperando desempate.", chosen())
    fireEvent.click(button("Time Amarelo"))
    fireEvent.click(button("Confirmar"))

    expect(await screen.findByText("Quem fica já foi escolhido.")).toBeDefined()
    expect(screen.queryByText(/Outra pessoa/)).toBeNull()
  })

  test("does not cancel another end before the person sees it", async () => {
    const api = await openTied()
    const text = "A partida foi encerrada de novo. Confira antes de continuar."
    refuseWith(api, "match_end_changed", text, tied({ endedAt: LATER_END }))
    fireEvent.click(button("Time Amarelo"))
    fireEvent.click(button("Cancelar"))

    expect((await screen.findByRole("alert")).textContent).toBe(text)
    await idle(api)
    expect(screen.queryByTitle("Sua escolha")).toBeNull()
    answerWith(api, playing({ number: 1 }))
    settle()
    fireEvent.click(button("Cancelar"))
    await waitFor(() => expect(question()).toBeNull())
    expect(api.writes().map(({ body }) => body)).toEqual([
      { action: "cancel", endedAt: ENDED.endedAt },
      { action: "cancel", endedAt: LATER_END },
    ])
  })

  test.each([
    ["one that came back too many times", () => refusal(409, "too_many_reopenings", "Essa partida já voltou vezes demais. Escolha quem fica."), "Essa partida já voltou vezes demais. Escolha quem fica."],
    ["no connection", lost, "Sem conexão. Tenta de novo em instantes."],
    [
      "one for being of another account, when the same one is back",
      () => refusal(409, "sender_changed", "Isso foi marcado com outra conta. Entre com ela para enviar."),
      "Não deu para salvar. Tenta de novo.",
    ],
  ])("keeps the question and the choice with %s", async (_, answer, text) => {
    const api = await openTied()
    api.handlers[TIEBREAK] = answer
    fireEvent.click(button("Time Amarelo"))
    fireEvent.click(button("Cancelar"))

    expect((await screen.findByRole("alert")).textContent).toBe(text)
    await idle(api)
    expect(screen.getByTitle("Sua escolha")).toBeDefined()
    expect(button("Confirmar").getAttribute("disabled")).toBeNull()
  })

  test.each([
    ["Cancelar", "A partida não voltou."],
    ["Confirmar", "Quem fica não foi escolhido."],
  ])("%s of an account from outside the group sends nothing", async (name, unsaved) => {
    const api = await openTied()
    fireEvent.click(button("Time Amarelo"))
    await signInOnAnotherTab({ ...api, getSession: auth.getSession })
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    const reads = api.reads().filter(({ route }) => route === ROUTES.match).length
    fireEvent.click(button(name))

    await expectChangeNotice(unsaved)
    expect(api.writes()).toEqual([])
    expect(api.reads().filter(({ route }) => route === ROUTES.match)).toHaveLength(reads)
  })

  test("another account after a try without an answer is not told that nothing was saved", async () => {
    const api = await openTied()
    api.handlers[TIEBREAK] = lost
    fireEvent.click(button("Cancelar"))
    await screen.findByRole("alert")
    await idle(api)
    fireEvent.click(button("Time Amarelo"))
    await signInOnAnotherTab({ ...api, getSession: auth.getSession })
    fireEvent.click(button("Cancelar"))

    await expectChangeNotice()
    expect(api.writes()).toHaveLength(1)
  })

  test("a correction that undoes the draw leads on, and one still open is not lost", async () => {
    address.search = "tab=timeline"
    const goals = [goalOf(1, PLAYERS.ANA), goalOf(2, PLAYERS.CAIO)]
    const api = await openMatch(matchWith(goals, { number: 1 }))
    fireEvent.click(await screen.findByRole("button", { name: "Corrigir lance: Gol de Ana" }))
    await screen.findByRole("dialog", { name: "Corrigir lance" })
    await changeElsewhere(api, matchWith(goals, { number: 1, status: "awaiting_tiebreak", endedAt: ENDED.endedAt, endedBy: byPedro, canReopen: true }))
    await screen.findByText("A partida foi encerrada por Pedro.")
    expect(screen.getByRole("dialog", { name: "Corrigir lance" })).toBeDefined()
    expect(question()).toBeNull()

    await changeElsewhere(api, matchWith([goals[0]!], { ...ENDED, number: 1, endedBy: byPedro }))
    await screen.findByText("Encerrada")
    expect(navigation.replace).not.toHaveBeenCalled()
    fireEvent.click(button("Fechar"))
    await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
    expect(question()).toBeNull()
  })
})

test("the assist that is being given from the timeline is not lost with the end", async () => {
  address.search = "tab=timeline"
  const goal = goalOf(1, PLAYERS.ANA)
  const api = await openMatch(matchWith([goal], { number: 1 }))
  fireEvent.click(await screen.findByRole("button", { name: "Completar assistência: Gol de Ana" }))
  await screen.findByRole("dialog", { name: "Assistência de?" })
  await changeElsewhere(api, matchWith([goal], { ...ENDED, number: 1, endedBy: byPedro }))
  await screen.findByText("A partida foi encerrada por Pedro.")
  expect(navigation.replace).not.toHaveBeenCalled()

  // The goal goes away with a correction, and the sheet with it.
  await changeElsewhere(api, matchWith([], { ...ENDED, number: 1, endedBy: byPedro }))
  await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
})

test("the question of the draw waits for the assist that is being given from the timeline", async () => {
  address.search = "tab=timeline"
  const goals = [goalOf(1, PLAYERS.ANA), goalOf(2, PLAYERS.CAIO)]
  const api = await openMatch(matchWith(goals, { number: 1 }))
  fireEvent.click(await screen.findByRole("button", { name: "Completar assistência: Gol de Ana" }))
  await screen.findByRole("dialog", { name: "Assistência de?" })
  await changeElsewhere(api, matchWith(goals, { number: 1, status: "awaiting_tiebreak", endedAt: ENDED.endedAt, endedBy: byPedro, canReopen: true }))
  await screen.findByText("A partida foi encerrada por Pedro.")
  expect(screen.getByRole("dialog", { name: "Assistência de?" })).toBeDefined()
  expect(question()).toBeNull()

  const finish = leaveSlowly()
  fireEvent.click(button("Fechar"))
  await waitFor(() => expect(document.querySelector("[data-slot=sheet-content][data-closed]")).not.toBeNull())
  expect(question()).toBeNull()
  finish()
  await waitFor(() => expect(question()?.contains(document.activeElement)).toBe(true))
})

describe("a match that somebody else ended", () => {
  test.each([
    ["with who did it", byPedro, "A partida foi encerrada por Pedro."],
    ["without a name", null, "A partida foi encerrada."],
  ])("is told once, %s, and leads to the next match", async (_, endedBy, text) => {
    const api = await openMatch(playing(), { role: "moderator" })
    await changeElsewhere(api, finished({ endedBy }))
    await changeElsewhere(api, finished({ endedBy }))

    expect(await screen.findAllByText(text)).toHaveLength(1)
    expect(navigation.replace.mock.calls).toEqual([[NEXT]])
  })

  test("in a draw is told with the question, and not again once somebody chooses", async () => {
    const api = await openMatch(playing({ number: 1 }))
    await changeElsewhere(api, tied())
    expect(await screen.findByText("A partida foi encerrada por Pedro.")).toBeDefined()
    expect(question()).not.toBeNull()
    await changeElsewhere(api, chosen())

    await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
    expect(screen.getAllByText("A partida foi encerrada por Pedro.")).toHaveLength(1)
  })

  test("by the same person on another device is not told, but leads on too", async () => {
    const api = await openMatch(playing())
    await changeElsewhere(api, finished({ endedBy: byMe }))

    await waitFor(() => expect(navigation.replace.mock.calls).toEqual([[NEXT]]))
    expect(screen.queryByText(/foi encerrada/)).toBeNull()
  })

  test("leaves the player on it, with the way back to the game", async () => {
    const api = await openMatch(playing(), { role: "player" })
    await changeElsewhere(api, finished())

    expect(await screen.findByRole("link", { name: "Abrir o jogo" })).toBeDefined()
    expect(screen.queryByText(/foi encerrada/)).toBeNull()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  const follow = (match: Match) => {
    const told = vi.spyOn(toast, "info")
    const options = { place: PLACE, isOperator: true, isHeld: false }
    const { result, rerender } = renderHook(useMatchEnd, {
      initialProps: { ...options, match: received(match), isRead: false },
    })
    const read = (now: Match, isHeld = false, isOperator = true) => rerender({ ...options, match: received(now), isRead: true, isHeld, isOperator })
    return { told, result, read }
  }

  test("before the screen opened is not news, even when what was kept says otherwise", () => {
    const { told, read } = follow(playing())
    read(finished())

    expect(told).not.toHaveBeenCalled()
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("does not lead on when the correction that held the screen leaves a draw, nor after the choice", () => {
    const { read } = follow(playing({ number: 1 }))
    read(playing({ number: 1 }), true)
    read(finished({ number: 1 }), true)
    const tiedAgain = tied({ canReopen: false })
    read(tiedAgain, true)
    read(tiedAgain)
    read(chosen())

    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("leaves on it who stopped operating it while the screen was held, also when they operate it again", () => {
    const { read } = follow(playing())
    const over = finished()
    read(playing(), true)
    read(over, true)
    read(over, true, false)
    read(over, false, false)
    read(over)

    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("is no news for who ended it here, whose account has no name, and leads on before any other read", () => {
    const { told, result, read } = follow(playing())
    result.current.noteEnding()
    read(finished({ endedBy: null }))

    expect(told).not.toHaveBeenCalled()
    expect(navigation.replace.mock.calls).toEqual([[NEXT]])
  })
})
