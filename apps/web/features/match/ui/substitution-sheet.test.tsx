import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import type { SubstituteInMatchRequest } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { expectChangeNotice, signInOnAnotherTab } from "../../access/test-support"
import { SESSION as ACCOUNT } from "../../group-shell/testing"
import { offered } from "../../lineup/testing"
import { refusal } from "../../players/test-support"
import { changeAccess } from "../../sessions/test-support"
import { choose, openLineup, openMenu, OUTSIDE, settle, tap } from "./lineup-testing"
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

const sent = (api: { writes: () => { body: unknown }[] }) => api.writes()[0]?.body as SubstituteInMatchRequest
const heading = (name: string) => screen.queryByRole("heading", { name })

test("has who is on the field, by team, and then who can come in, by where they are", async () => {
  await openLineup()
  await choose("Substituir jogador")
  expect(offered()).toEqual({ "Time Amarelo": ["Marcão", "Ana"], "Time Vermelho": ["Caio"] })
  tap(/Ana$/)

  expect(offered()).toEqual({
    "Na fila": ["Gil"],
    "Times esperando": ["EvaTime Preto"],
    "Do grupo": ["Ivo"],
    Goleiros: ["KimPara pôr no gol, use Trocar goleiro"],
  })
  expect(screen.getByRole("searchbox")).toBeDefined()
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

test("undone in its notice, who left is back", async () => {
  await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  tap("Substituir")
  const notice = (await screen.findByText("Gil entrou no lugar de Ana.")).closest<HTMLElement>("[role=status]")!
  settle()
  fireEvent.click(within(notice).getByRole("button", { name: "Desfazer" }))

  await screen.findByText("Troca de Ana desfeita.")
  expect(button("Marcar gol de Ana")).toBeDefined()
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

test("without an answer, tells to check, and forgets it once the match has the change", async () => {
  const api = await openLineup()
  api.handlers[ROUTES.substitutions] = () => Promise.reject(new TypeError("Failed to fetch"))
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  tap("Substituir")
  const told = /Troca de Ana por Gil pode não ter sido registrada/
  await screen.findByText(told)
  const event = {
    id: sent(api).clientEventId,
    type: "substitution",
    minuteS: 0,
    teamId: api.has.match.teams.a.id,
    playerId: ANA.id,
    relatedPlayerId: GIL.id,
    reason: "none",
    isTemporary: true,
    recordedByMe: true,
  } as const
  await changeElsewhere(api, matchWith([event]))

  await waitFor(() => expect(screen.queryByText(told)).toBeNull())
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

test("sends nothing as who signed in on another tab from outside of the group", async () => {
  const api = await openLineup()
  await choose("Substituir jogador")
  tap(/Ana$/)
  tap(/Gil$/)
  await signInOnAnotherTab({ ...api, ...auth })
  api.handlers["GET /groups"] = () => Response.json({ groups: [] })
  tap("Substituir")

  await expectChangeNotice("A troca não foi registrada.")
  expect(api.writes()).toEqual([])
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
