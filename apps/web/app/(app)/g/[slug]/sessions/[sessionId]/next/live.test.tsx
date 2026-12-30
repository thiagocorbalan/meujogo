import type { GroupRole, NextMatch, Session } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { cleanup, fireEvent, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { OTHER_SESSION } from "../../../../../../../features/access/test-support"
import { SESSION } from "../../../../../../../features/group-shell/testing"
import { FakeEventSource } from "../../../../../../../features/live/test-support"
import { renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import {
  ana,
  black,
  button,
  caio,
  duda,
  enzo,
  gil,
  hear,
  leaving,
  pass,
  red,
  rotated,
  ROUTES,
  session,
  SETTLED_MS,
  tap,
  twoTeams,
  withNewTeam,
  yellow,
} from "../../../../../../../features/sessions/next-match-test-support"
import { later, matchOf, nextMatchOf, playedMatchOf } from "../../../../../../../features/sessions/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", sessionId: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, sessionId: navigation.sessionId }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["sessions", navigation.sessionId, "next"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const START = "Começar a partida 2"
const CHECK = "Confira antes de continuar."
const otherSuggestion = nextMatchOf({
  suggestion: { teamA: yellow, teamB: black, reason: "loser_leaves" },
  waitingTeams: [red],
})
const withFuller = { teams: [yellow, red, { ...black, players: [duda, gil] }] }

beforeEach(() => {
  vi.useFakeTimers()
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  navigation.slug = SLUG
  navigation.sessionId = session.id
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(next: NextMatch = nextMatchOf(), fields: Partial<Session> = {}, role: GroupRole = "admin") {
  const api = stubApi({
    [ROUTES.session]: () => Response.json({ ...session, ...fields }),
    [ROUTES.next]: () => Response.json(next),
  })
  const queryClient = renderInGroup(<Page />, role)
  await pass(SETTLED_MS + 50)
  return { ...api, queryClient }
}

const card = () => document.querySelector('[data-slot="matchup-card"]')?.textContent
const notice = () => screen.queryByRole("alert")?.textContent
const serve = (api: Awaited<ReturnType<typeof open>>, next: NextMatch, fields: Partial<Session> = {}) => {
  api.handlers[ROUTES.next] = () => Response.json(next)
  api.handlers[ROUTES.session] = () => Response.json({ ...session, ...fields })
}

test("the screen has one channel of the session, which closes with it", async () => {
  await open()
  await hear()
  expect(FakeEventSource.opened.map(({ url }) => url)).toEqual([expect.stringContaining(`${session.id}/events`)])

  cleanup()
  expect(FakeEventSource.open).toHaveLength(0)
})

describe("what another device changed before the tap got to the API", () => {
  test.each<[string, NextMatch, Partial<Session>, string]>([
    ["the suggestion", otherSuggestion, {}, "A sugestão mudou."],
    ["who plays for a team", nextMatchOf(), withFuller, "O Time Preto mudou."],
  ])("%s is told, and starts nothing until the person decides again", async (_, next, fields, text) => {
    const api = await open()
    api.handlers[ROUTES.start] = () => Response.json(matchOf())
    serve(api, next, fields)
    await tap(START)
    expect(notice()).toBe(`${text} ${CHECK}`)
    expect(api.writes()).toEqual([])

    await pass(SETTLED_MS)
    await tap(START)
    expect(api.writes()).toHaveLength(1)
  })

  test("who marks nothing sees no notice of what is not about the match", async () => {
    const api = await open()
    serve(api, nextMatchOf({ queue: [enzo] }))
    await hear()

    expect(notice()).toBeUndefined()
    expect(screen.getByText("Enzo")).toBeDefined()
  })
})

test("a tap on what just changed under the finger starts nothing", async () => {
  const api = await open()
  serve(api, otherSuggestion)
  await hear()
  fireEvent.click(button(START))
  await pass(0)

  expect(card()).toContain("Amarelo × Preto")
  expect(api.writes()).toEqual([])
})

test("the teams that the person traded stay, next to the new suggestion", async () => {
  const api = await open()
  await tap("Trocar times")
  fireEvent.click(within(screen.getByRole("group", { name: "Time B" })).getByRole("button", { name: "Time Amarelo" }))
  serve(api, otherSuggestion)
  await hear()

  expect(within(screen.getByRole("dialog")).getByRole("alert").textContent).toBe(`A sugestão mudou. ${CHECK}`)
  await tap("Fechar")
  expect(card()).toContain("Vermelho × Amarelo" + "Sugestão: Amarelo × Preto")
})

test("the question about the empty goal closes when who plays changes", async () => {
  const missingGoalkeeperSlots = [{ side: "a" as const }]
  const api = await open(nextMatchOf({ missingGoalkeeperSlots }))
  await tap(START)
  expect(screen.getByRole("dialog", { name: "Time Vermelho está sem goleiro" })).toBeDefined()
  serve(api, nextMatchOf({ missingGoalkeeperSlots }), withFuller)
  await hear()

  expect(screen.queryByRole("dialog")).toBeNull()
  expect(notice()).toBe(`O Time Preto mudou. ${CHECK}`)
  expect(api.writes()).toEqual([])
})

test("a match that somebody else started is the one that opens, and what was not saved is told", async () => {
  const api = await open()
  await tap("Trocar times")
  fireEvent.click(within(screen.getByRole("group", { name: "Time B" })).getByRole("button", { name: "Time Amarelo" }))
  const second = playedMatchOf({ id: matchOf().id, number: 2, status: "in_progress" })
  serve(api, nextMatchOf({ step: null, lastMatchId: second.id, suggestion: null, waitingTeams: [] }), {
    matches: [playedMatchOf(), second],
  })
  await hear()

  expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${session.id}/matches/${second.id}`)
  expect(screen.getByText("A partida 2 já começou.")).toBeDefined()
  expect(api.writes()).toEqual([])
})

describe("a session that ended on another device", () => {
  const LOST = "O que você escolheu não foi salvo."
  const over = nextMatchOf({ step: null, suggestion: null, waitingTeams: [] })

  test.each([
    ["closed", `A sessão foi encerrada. ${LOST}`],
    ["canceled", `A sessão foi cancelada. ${LOST}`],
  ] as const)("(%s) leads to its screen, and what was chosen is told not to be saved", async (status, text) => {
    const api = await open(leaving(), twoTeams)
    fireEvent.click(screen.getByRole("checkbox", { name: "Ana" }))
    serve(api, over, { ...twoTeams, status })
    await hear()

    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${session.id}`)
    expect(screen.getByText(text)).toBeDefined()
  })

  test("says nothing to who had chosen nothing", async () => {
    const api = await open()
    serve(api, over, { status: "canceled" })
    await hear()

    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/sessions/${session.id}`)
    expect(screen.queryByText(/não foi salvo/)).toBeNull()
  })
})

describe("who was marked to leave", () => {
  const openMarked = async () => {
    const api = await open(leaving(), twoTeams)
    fireEvent.click(screen.getByRole("checkbox", { name: "Ana" }))
    return api
  }
  const isMarked = (name: string) => screen.getByRole("checkbox", { name }).getAttribute("aria-checked")

  test("stays when more have to leave, and the admin is told", async () => {
    const api = await openMarked()
    serve(api, leaving({ leavingCount: 2, entering: [enzo, gil] }), twoTeams)
    await hear()

    expect(isMarked("Ana")).toBe("true")
    expect(notice()).toBe(`Agora saem 2. ${CHECK}`)
    expect((button("Confirmar quem sai") as HTMLElement).getAttribute("aria-disabled")).toBe("true")
  })

  test("leaves only with a second tap, when who enters changed before the first got to the API", async () => {
    const api = await openMarked()
    api.handlers[ROUTES.rotate] = () => Response.json(rotated)
    serve(api, leaving({ entering: [gil] }), twoTeams)
    await tap("Confirmar quem sai")
    expect(notice()).toBe(`Quem entra mudou. ${CHECK}`)
    expect(api.writes()).toEqual([])

    await pass(SETTLED_MS)
    await tap("Confirmar quem sai")
    expect(api.writes()).toEqual([{ route: ROUTES.rotate, body: { leavingPlayerIds: [ana.id], enteringPlayerIds: [gil.id] } }])
  })

  test("is told to be of no use when the queue goes to the other team", async () => {
    const api = await openMarked()
    serve(api, leaving({ team: red, canLeave: [caio] }), twoTeams)
    await hear()

    expect(isMarked("Caio")).toBe("false")
    expect(notice()).toBe(`A fila agora entra no Time Vermelho. ${CHECK}`)
  })

  test("is told to be of no use when another admin already chose", async () => {
    const api = await openMarked()
    serve(api, rotated, { ...twoTeams, teams: [{ ...yellow, players: [enzo] }, red], queue: [ana] })
    await hear()

    expect(screen.queryByRole("checkbox")).toBeNull()
    expect(notice()).toContain("Já não falta escolher quem sai.")
  })
})

describe("the team that was being formed", () => {
  test("is not another one when somebody else forms it first", async () => {
    const api = await open(withNewTeam())
    await tap("Formar Time Azul com a fila")
    serve(api, withNewTeam({ position: 5, vest: { name: "Branco", hex: "#FFFFFF" } }))
    await hear()

    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.getByText("Outra pessoa já formou esse time.")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("goes away with who left the queue, and does not come back by itself", async () => {
    const api = await open(withNewTeam())
    await tap("Formar Time Azul com a fila")
    serve(api, nextMatchOf({ queue: [enzo] }))
    await hear()
    expect(screen.getByText("A fila ainda não completa um time.")).toBeDefined()
    serve(api, withNewTeam())
    await hear()

    expect(screen.queryByRole("dialog")).toBeNull()
  })

  const FORM = "Formar Time Azul com a fila"
  const openToForm = async (next = withNewTeam()) => {
    const api = await open(next)
    api.handlers[ROUTES.formTeam] = () => Response.json(nextMatchOf())
    await tap(FORM)
    await pass(SETTLED_MS)
    return api
  }
  const sheetNotice = () => within(screen.getByRole("dialog")).getByRole("alert").textContent
  const white = { name: "Branco", hex: "#FFFFFF" }

  test.each([
    ["who enters", { players: [gil, duda] }, "Quem entra mudou.", "Formar Time Azul", { name: "Azul", hex: "#2F6FD6" }],
    ["the free color", { vest: white }, "Agora é o Time Branco.", "Formar Time Branco", white],
  ])("%s, changed before the tap got to the API, forms it only with a second tap", async (_, offer, text, form, vest) => {
    const api = await openToForm()
    serve(api, withNewTeam(offer))
    await tap("Formar Time Azul")
    expect(sheetNotice()).toBe(`${text} ${CHECK}`)
    expect(api.writes()).toEqual([])

    await pass(SETTLED_MS)
    await tap(form)
    const enteringPlayerIds = withNewTeam(offer).newTeam?.players.map(({ id }) => id)
    expect(api.writes()).toEqual([{ route: ROUTES.formTeam, body: { vest, position: 4, enteringPlayerIds } }])
  })

  test("forms nothing in a color that another team took before the tap got to the API", async () => {
    const api = await openToForm()
    await tap("Branco")
    await pass(SETTLED_MS)
    const owner = { ...yellow, name: "Time Branco", colorName: "Branco", colorHex: "#FFFFFF" }
    serve(api, { ...withNewTeam(), waitingTeams: [owner] })
    await tap("Formar Time Branco")

    expect(screen.getByText("Essa cor já é do Time Branco.")).toBeDefined()
    expect(api.writes()).toEqual([])
  })

  test("keeps the color chosen here, until another team has it", async () => {
    const api = await open(withNewTeam())
    await tap("Formar Time Azul com a fila")
    await tap("Branco")
    await tap("Fechar")
    await tap("Formar Time Azul com a fila")
    expect(button("Formar Time Branco")).toBeDefined()

    serve(api, { ...withNewTeam(), waitingTeams: [{ ...yellow, name: "Time Branco", colorName: "Branco", colorHex: "#FFFFFF" }] })
    await hear()
    expect(button("Formar Time Azul")).toBeDefined()
    expect(screen.getByText("Essa cor já é do Time Branco.")).toBeDefined()
  })
})

test("an answer that is older than the one on the screen does not take its place", async () => {
  const api = await open(nextMatchOf({ serverNow: "2026-11-10T23:15:00.000Z" }))
  serve(api, { ...otherSuggestion, serverNow: "2026-11-10T23:14:00.000Z" })
  await hear()

  expect(card()).toContain("Vermelho × Preto")
})

describe("another account that signed in on another tab", () => {
  const forget = (api: Awaited<ReturnType<typeof open>>) => {
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  }

  test.each([
    ["starts nothing", nextMatchOf(), {}, () => tap(START), "A partida não começou."],
    [
      "takes nobody out",
      leaving(),
      twoTeams,
      async () => {
        fireEvent.click(screen.getByRole("checkbox", { name: "Ana" }))
        await tap("Confirmar quem sai")
      },
      "O rodízio não foi feito.",
    ],
    [
      "does not say where the queue goes",
      leaving({ canChangeTeam: true }),
      twoTeams,
      () => tap("Time Vermelho"),
      "O time que recebe a fila não mudou.",
    ],
    [
      "forms no team",
      withNewTeam(),
      {},
      async () => {
        await tap("Formar Time Azul com a fila")
        await pass(SETTLED_MS)
        await tap("Formar Time Azul")
      },
      "O time não foi formado.",
    ],
  ])("%s", async (_, next, fields, act, unsaved) => {
    const api = await open(next, fields)
    forget(api)
    const readBefore = api.reads().filter(({ route }) => route === ROUTES.next).length
    await act()

    expect(screen.getByText(`Outra conta entrou neste navegador. ${unsaved}`)).toBeDefined()
    expect(api.writes()).toEqual([])
    expect(api.reads().filter(({ route }) => route === ROUTES.next)).toHaveLength(readBefore)
  })

  test("does not keep what was answered to the one that left", async () => {
    const api = await open(leaving(), twoTeams)
    const { response, answer } = later()
    api.handlers[ROUTES.rotate] = () => response
    fireEvent.click(screen.getByRole("checkbox", { name: "Ana" }))
    await tap("Confirmar quem sai")
    api.queryClient.setQueryData(["access"], { status: "signed_out" })
    answer(Response.json(rotated))
    await pass(50)

    const kept = api.queryClient.getQueryData<NextMatch>(["groups", SLUG, "sessions", "next-match", session.id])
    expect(kept?.step).toBe("leaving")
  })
})
