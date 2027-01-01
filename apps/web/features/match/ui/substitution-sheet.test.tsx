import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { SubstituteInMatchRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, signInOnAnotherTab } from "../../access/test-support"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { offered } from "../../lineup/testing"
import { refusal } from "../../players/test-support"
import { attendanceQuery } from "../../sessions/attendance-queries"
import { attendanceOf, changeAccess } from "../../sessions/test-support"
import { choose, loseConnection, openLineup, openMenu, readList, OUTSIDE, settle, tap } from "./lineup-testing"
import { button, changeElsewhere, ENDED, matchWith, PLACE, PLAYERS, ROUTES, startMatch } from "./testing"

const { KEEPER, ANA } = PLAYERS
const { GIL, EVA, IVO } = OUTSIDE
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

type Api = Awaited<ReturnType<typeof openLineup>>
const playersOf = (queryClient: Api["queryClient"]) =>
  queryClient.getQueryData(attendanceQuery(PLACE.slug, PLACE.sessionId).queryKey)?.players.map(({ id }) => id)
const sent = (api: { writes: () => { body: unknown }[] }) => api.writes()[0]?.body as SubstituteInMatchRequest
const heading = (name: string) => screen.queryByRole("heading", { name })

test("who leaves is on the field, by team", async () => {
  await openLineup()
  await choose("Substituir jogador")
  expect(offered()).toEqual({ "Time Amarelo": ["Marcão", "Ana"], "Time Vermelho": ["Caio"] })
})

test.each([
  ["of the queue, for this match", GIL, "Cansaço", "Temporária", { reason: "fatigue", type: "temporary" }],
  ["of a team that waits, for good", EVA, "Rodízio", "Permanente", { reason: "rotation", type: "permanent" }],
  ["of the group, without a reason", IVO, "Sem motivo", "Temporária", { reason: "none", type: "temporary" }],
])("somebody %s comes in at once", async (_, entering, reason, type, expected) => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(new RegExp(`${entering.name}(Time Preto)?$`))
  tap(reason)
  tap(type)
  tap("Substituir")

  await screen.findByText(`${entering.name} entrou no lugar de Ana.`)
  expect(button(`Marcar gol de ${entering.name}`)).toBeDefined()
  await waitFor(() => expect(sent(api)).toMatchObject({ outPlayerId: ANA.id, inPlayerId: entering.id, ...expected }))
})

test("without network, somebody of the list that came with the match comes in", async () => {
  await loseConnection(await openLineup(), auth.getSession)
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  tap("Cansaço")
  tap("Temporária")
  tap("Substituir")

  expect(await screen.findByRole("button", { name: "Marcar gol de Gil" })).toBeDefined()
})

describe("the list that came with the match", () => {
  const { attendance } = ROUTES

  test.each([
    ["does not say in time who is signed in", () => auth.getSession.mockRejectedValue(new DOMException("too long", "TimeoutError"))],
    ["fails to say who is signed in", () => auth.getSession.mockResolvedValue({ data: null, error: { status: 502 } })],
    ["fails to read it again", ({ handlers }: Api) => void (handlers[attendance] = () => new Response("", { status: 503 }))],
    ["does not read it again in time", ({ handlers }: Api) => void (handlers[attendance] = () => Promise.reject(new DOMException("too long", "TimeoutError")))],
  ])("is used when the API %s", async (_, change) => {
    const api = await openLineup()
    await readList(api)
    change(api)
    await openMenu()
    fireEvent.click(screen.getByRole("menuitem", { name: "Substituir jogador" }))

    expect(await screen.findByRole("heading", { name: "Quem sai?" }, { timeout: 3_000 })).toBeDefined()
  })

  /** The sheet is open, and the API holds what it has to say. */
  async function openHeld() {
    const api = await openLineup()
    await readList(api)
    let answer: (response: Response) => void = () => {}
    api.handlers[attendance] = () => new Promise<Response>((resolve) => (answer = resolve))
    const reads = () => api.reads().filter(({ route }) => route === attendance).length
    const before = reads()
    await choose("Substituir jogador")
    await waitFor(() => expect(reads()).toBeGreaterThan(before))
    return { ...api, answer: (response: Response) => answer(response) }
  }

  test("shows up while the API says nothing, and gives way to the one that arrives", async () => {
    const { answer, queryClient } = await openHeld()
    expect(screen.queryByRole("status", { name: "Carregando os jogadores" })).toBeNull()
    answer(Response.json(attendanceOf({ players: [GIL] })))
    await waitFor(() => expect(playersOf(queryClient)).toEqual([GIL.id]))
    tap(/Ana$/)

    expect(offered()).toEqual({ "Na fila": ["Gil"] })
  })

  test("stays as it is once somebody was chosen, until the choice starts over", async () => {
    const { answer, queryClient } = await openHeld()
    tap(/Ana$/)
    const shown = offered()
    answer(Response.json(attendanceOf({ players: [GIL] })))
    await waitFor(() => expect(playersOf(queryClient)).toEqual([GIL.id]))
    expect(offered()).toEqual(shown)
    tap("Voltar")
    tap(/Ana$/)

    expect(offered()).toEqual({ "Na fila": ["Gil"] })
  })

  test.each([
    [401, "unauthenticated"],
    [403, "forbidden"],
    [404, "not_found"],
  ])("goes away when the API answers %s, also with somebody chosen", async (status, code) => {
    const { answer, handlers } = await openHeld()
    tap(/Ana$/)
    handlers[attendance] = () => new Promise<Response>(() => {})
    answer(refusal(status, code, "Não pode."))

    await waitFor(() => expect(heading("Quem entra?")).toBeNull())
    const retry = screen.queryByRole("button", { name: "Tentar de novo" })
    if (retry) fireEvent.click(retry)
    expect(heading("Quem entra?")).toBeNull()
    expect(heading("Quem sai?")).toBeNull()
  })
})

test("without network and without the list, says that it could not be read", async () => {
  const api = await openLineup()
  api.handlers[ROUTES.attendance] = () => Promise.reject(new TypeError("Failed to fetch"))
  await openMenu()
  fireEvent.click(screen.getByRole("menuitem", { name: "Substituir jogador" }))

  // The API is asked twice.
  expect(await screen.findByText("Sem conexão. Tenta de novo em instantes.", {}, { timeout: 3_000 })).toBeDefined()
})

describe("an injury", () => {
  test("says what it does, does not ask for how long, and takes who comes in", async () => {
    const api = await openLineup()
    await choose("Substituir jogador")
    tap(/Ana$/)
    tap(/Gil$/)
    expect(screen.queryByText(/fica como lesionado/)).toBeNull()
    tap("Lesão")
    expect(screen.getByText("Ana fica como lesionado daqui para a frente.")).toBeDefined()
    expect(screen.queryByRole("group", { name: "Tipo" })).toBeNull()
    tap("Substituir")

    await waitFor(() =>
      expect(sent(api)).toMatchObject({ outPlayerId: ANA.id, inPlayerId: GIL.id, reason: "injury", type: "permanent" })
    )
  })

  test("goes without anybody to come in", async () => {
    const api = await openLineup()
    await choose("Substituir jogador")
    tap(/Ana$/)
    tap(/^Ninguém/)
    expect(within(screen.getByRole("group", { name: "Motivo" })).getAllByRole("button")).toHaveLength(1)
    tap("Substituir")

    await screen.findByText("Ana se machucou.")
    await waitFor(() => expect(sent(api)).toMatchObject({ outPlayerId: ANA.id, reason: "injury", type: "permanent" }))
    expect(sent(api)).not.toHaveProperty("inPlayerId")
  })

  test("is the only way out of the goal, which has a change of its own", async () => {
    const api = await openLineup()
    await choose("Substituir jogador")
    tap(/Marcão$/)
    expect(heading("Quem entra?")).toBeNull()
    tap("Substituir")

    await waitFor(() => expect(sent(api)).toMatchObject({ outPlayerId: KEEPER.id, reason: "injury" }))
  })
})

test("who came in only for the match can only be changed for the match", async () => {
  const base = matchWith([])
  const { a, b } = base.teams
  const guest = { teamId: a.id, role: "outfield", enteredAtS: 30, leftAtS: null } as const
  await openLineup({
    match: {
      teams: { a: { ...a, players: [...a.players, { ...EVA, role: "outfield" }] }, b },
      people: [...base.people, EVA],
      participations: [...base.participations, { ...guest, playerId: EVA.id }],
    },
  })
  await choose("Substituir jogador")
  tap(/Eva$/)
  tap(/Gil$/)

  const types = within(screen.getByRole("group", { name: "Tipo" })).getAllByRole("button")
  expect(types.map(({ textContent }) => textContent)).toEqual(["Temporária"])
})

test("a double tap neither skips a step nor changes twice", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  const row = button(/Ana$/)
  fireEvent.click(row)
  fireEvent.click(button(/Gil$/))
  expect(heading("Quem entra?")).toBeDefined()
  settle()
  tap(/Gil$/)
  const save = button("Substituir")
  fireEvent.click(save)
  fireEvent.click(save)

  await screen.findByText("Gil entrou no lugar de Ana.")
  await waitFor(() => expect(api.writes()).toHaveLength(1))
  expect(screen.queryByText(/não foi registrada/)).toBeNull()
})

test("refused by the API, names who did not come in", async () => {
  const api = await openLineup()
  api.handlers[ROUTES.substitutions] = () => refusal(409, "player_not_available", "Essa pessoa não pode entrar agora.")
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  tap("Substituir")

  await screen.findByText("Troca de Ana por Gil não foi registrada. Essa pessoa não pode entrar agora.")
  expect(button("Marcar gol de Ana")).toBeDefined()
})

describe("who can come in", () => {
  test("not read yet, waits, and once it fails, can be read again", async () => {
    const api = await openLineup()
    const read = api.handlers[ROUTES.attendance]!
    api.handlers[ROUTES.attendance] = () => refusal(400, "invalid", "Não deu para ler.")
    await openMenu()
    fireEvent.click(screen.getByRole("menuitem", { name: "Substituir jogador" }))
    await screen.findByRole("status", { name: "Carregando os jogadores" })
    await screen.findByText("Não deu para ler.")
    api.handlers[ROUTES.attendance] = read
    fireEvent.click(button("Tentar de novo"))

    await screen.findByRole("heading", { name: "Quem sai?" })
  })

  test("is not read by who signed in on another tab from outside of the group", async () => {
    const api = await openLineup()
    await signInOnAnotherTab({ ...api, ...auth })
    api.handlers["GET /groups"] = () => Response.json({ groups: [] })
    api.handlers[ROUTES.attendance] = () => refusal(404, "not_found", "Não encontramos.")
    const before = api.reads().length
    await openMenu()
    fireEvent.click(screen.getByRole("menuitem", { name: "Substituir jogador" }))

    await expectChangeNotice("Ninguém foi substituído.")
    expect(api.reads().slice(before).map(({ route }) => route)).not.toContain(ROUTES.attendance)
  })
})

test("is not taken as of who signed in on another tab from outside of the group", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  tap("Substituir")

  await expectChangeNotice()
  expect(api.writes()).toMatchObject([{ sender: ACCOUNT.user.id }])
})

describe("closes by itself", () => {
  const isClosed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())

  test("when the person no longer operates the game", async () => {
    const api = await openLineup()
    await choose("Substituir jogador")
    await changeAccess(api.queryClient, (access) => ({
      ...access,
      groups: access.groups.map((group) => ({ ...group, role: "player" as const })),
    }))
    await isClosed()
  })

  test("when the match ends on another device", async () => {
    const api = await openLineup()
    await choose("Substituir jogador")
    await changeElsewhere(api, matchWith([], ENDED))
    await isClosed()
  })
})

test("closed with the keyboard, records nothing and gives the focus back to the menu", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })

  await waitFor(() => expect(document.activeElement).toBe(button("Mais opções")))
  expect(api.writes()).toEqual([])
})

test("who went to the goal on another device is not taken for injured", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  const { a, b } = api.has.match.teams
  await changeElsewhere(api, matchWith([], { teams: { a: { ...a, players: [{ ...ANA, role: "goalkeeper" }] }, b } }))

  await screen.findByRole("heading", { name: "Quem sai?" })
})

test("who left on another device takes the sheet back to the first question", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  const { a, b } = api.has.match.teams
  await changeElsewhere(api, matchWith([], { teams: { a: { ...a, players: [KEEPER] }, b } }))

  await screen.findByRole("heading", { name: "Quem sai?" })
})

test.each([
  ["a player", "player", {}],
  ["who operates a match that is over", "admin", ENDED],
] as const)("is not offered to %s", async (_, role, fields) => {
  startMatch(matchWith([], fields), { role })
  await screen.findByRole("heading", { name: /de 6$/ })
  await act(async () => {})
  const menu = screen.queryByRole("button", { name: "Mais opções" })
  if (menu) await openMenu()

  expect(screen.queryByRole("menuitem", { name: "Substituir jogador" })).toBeNull()
  expect(screen.queryByRole("menuitem", { name: "Trocar goleiro" })).toBeNull()
})

test("opened, has the focus on its question", async () => {
  await openLineup()
  await choose("Substituir jogador")

  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Quem sai?" })))
})
