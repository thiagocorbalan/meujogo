import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, GroupSettings, Member } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { accessQuery } from "../../../../../../../features/access/access-query"
import { comeBackToTab, expectChangeNotice, settle, signInOnAnotherTab } from "../../../../../../../features/access/test-support"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { linkedPlayer, memberOf, MEMBERS_PATH } from "../../../../../../../features/members/test-support"
import { playersQuery } from "../../../../../../../features/players/player-queries"
import { PLAYERS_PATH, refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { authClient } from "../../../../../../../lib/auth-client"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "members"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const LIST = `GET ${MEMBERS_PATH}`
const GROUPS = "GET /groups"
const TRANSFER = `POST /groups/${SLUG}/ownership-transfer`
const SETTINGS = `GET /groups/${SLUG}/settings`
const OFFLINE = "Sem conexão. Tenta de novo em instantes."

const rodrigo = memberOf({ name: "Rodrigo Ferraz", role: "owner", player: linkedPlayer("Rodrigo Ferraz", "Digão") })
const guga = memberOf({ name: "Guga", role: "admin" })
const bia = memberOf({ name: "Bia", role: "moderator" })
const igor = memberOf({ name: "Igor", role: "player", player: linkedPlayer("Igor") })
const everyone = [rodrigo, guga, bia, igor]

const settings: GroupSettings = {
  fieldPlayersPerTeam: 4,
  maxTeams: 3,
  sessionDurationMin: 60,
  matchDurationMin: 10,
  changeoverEnabled: false,
  changeoverMin: 2,
  goalkeeperMode: "fixed",
  rotationMode: "two_in_a_row",
  leftoverPolicy: "rotate_loser",
  assistsEnabled: true,
  drawMode: "balanced",
  eloKFactor: 32,
  requiresApproval: true,
  defaultVenueId: null,
  initialElo: 1200,
}

const pathOf = ({ id }: Member) => `${MEMBERS_PATH}/${id}`

type Handlers = Parameters<typeof stubApi>[0]

/** A tap, which in a browser also gives the focus. */
function press(button: HTMLElement) {
  button.focus()
  fireEvent.click(button)
}

/** What the API holds, which the writes of a test change. */
let server: { members: Member[]; role: GroupRole }

beforeEach(() => {
  navigation.slug = SLUG
  vi.mocked(authClient.getSession).mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

function open(role: GroupRole, members: Member[] = everyone, handlers: Handlers = {}) {
  server = { members, role }
  const api = stubApi({
    [LIST]: () => Response.json({ members: server.members }),
    [GROUPS]: () => Response.json({ groups: groupsAs(server.role) }),
    [SETTINGS]: () => Response.json(settings),
    [`GET /groups/${SLUG}/join-requests`]: () => Response.json({ requests: [] }),
    [`GET /groups/${SLUG}/invite`]: () => Response.json({ invite: null }),
    ...handlers,
  })
  return { api, queryClient: renderInGroup(<Page />, role) }
}

function setOnServer(member: Member, changes: Partial<Member>): Member {
  const changed = { ...member, ...changes }
  server.members = server.members.map((each) => (each.id === member.id ? changed : each))
  return changed
}

function removeOnServer({ id }: Member) {
  server.members = server.members.filter((each) => each.id !== id)
}

const rows = () => within(list()).getAllByRole("listitem").map((row) => row.textContent)
const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) })
const list = () => screen.getByRole("region", { name: "Lista de membros" })
const lostAnswer = () => Promise.reject(new TypeError("Failed to fetch"))

async function openSheet(name: string) {
  await screen.findByText(name)
  press(row(name))
  return within(await screen.findByRole("dialog", { name }))
}

async function ask(name: string, action: string) {
  const sheet = await openSheet(name)
  press(sheet.getByRole("button", { name: action }))
  return within(await screen.findByRole("alertdialog"))
}

async function askTransferTo(name: string) {
  const sheet = await openSheet("Rodrigo Ferraz")
  fireEvent.click(sheet.getByRole("button", { name: "Transferir a posse" }))
  press(sheet.getByRole("button", { name: new RegExp(`^${name}`) }))
  return within(await screen.findByRole("alertdialog"))
}

const roles = () => within(screen.getByRole("group", { name: "Papel" })).getAllByRole("button")
const pressedRole = () => roles().find((pill) => pill.getAttribute("aria-pressed") === "true")?.textContent
const pickRole = (label: string) => fireEvent.click(within(screen.getByRole("group", { name: "Papel" })).getByRole("button", { name: label }))
const noOverlay = () =>
  waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

describe("the list", () => {
  test("shows name, linked player and role, in the order of the API, with the count", async () => {
    open("owner")

    expect(await screen.findByText("Guga")).toBeDefined()
    expect(screen.getByRole("banner").textContent).toBe("Membros4 membros")
    expect(rows()).toEqual([
      "RFRodrigo FerrazJogador: DigãoDono",
      "GGugaSem jogador vinculadoAdmin",
      "BBiaSem jogador vinculadoModerador",
      "IIgorJogador: IgorJogador",
    ])
  })

  test("falls back to the name of the player, and then says there is none", async () => {
    open("owner", [rodrigo, memberOf({ name: null, player: linkedPlayer("Caio Lemos", "Caco") }), memberOf({ name: null })])

    await screen.findByText("Caio Lemos")
    expect(rows().slice(1)).toEqual(["CLCaio LemosJogador: CacoJogador", "Sem nomeSem jogador vinculadoJogador"])
  })

  test("shows that it is loading", () => {
    open("owner", [], { [LIST]: () => new Promise(() => {}) })

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.getByRole("heading", { level: 1, name: "Membros" })).toBeDefined()
  })

  test("shows the failure and loads again on request", async () => {
    const { api } = open("owner", everyone, { [LIST]: () => refusal(400, "bad_request", "O pedido veio com dados inválidos.") })

    expect((await screen.findByRole("alert")).textContent).toContain(OFFLINE)
    api.handlers[LIST] = () => Response.json({ members: everyone })
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))

    expect(await screen.findByText("Guga")).toBeDefined()
  })

  test("says the group is unavailable when the API stops finding it", async () => {
    open("owner", [], { [LIST]: () => refusal(404, "not_found", "Não encontramos o que você procurou.") })

    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
  })

  test("goes back to the group management", async () => {
    open("owner")
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
  })
})

describe("the owner alone in the group", () => {
  test("is offered the invite, and nothing to do with their own row", async () => {
    open("owner", [rodrigo])

    expect(await screen.findByText("Só você no grupo por enquanto.")).toBeDefined()
    expect(screen.getByRole("banner").textContent).toBe("Membros1 membro")
    expect(screen.queryByRole("button", { name: /^Rodrigo/ })).toBeNull()
    fireEvent.click(within(screen.getByRole("main")).getByRole("button", { name: "Convidar para o grupo" }))

    expect(await screen.findByRole("dialog", { name: "Convidar para o grupo" })).toBeDefined()
  })
})

describe("who can do what", () => {
  test.each(["moderator", "player"] as const)("CA2: the %s only reads the list", async (role) => {
    open(role)
    await screen.findByText("Guga")

    expect(within(list()).queryAllByRole("button")).toEqual([])
    expect(screen.queryByRole("button", { name: "Convidar para o grupo" })).toBeNull()
    expect(document.body.textContent).not.toContain("@")
  })

  test.each([
    ["owner", ["Rodrigo Ferraz", "Guga", "Bia", "Igor"]],
    ["admin", ["Bia", "Igor"]],
  ] as const)("the %s opens only the rows with something to do", async (role, names) => {
    open(role)
    await screen.findByText("Guga")

    const openers = within(list()).getAllByRole("button")
    expect(openers.map((opener) => names.find((name) => opener.textContent?.includes(name)))).toEqual(names)
  })

  test.each(["owner", "admin"] as const)("the %s invites from the header", async (role) => {
    open(role)
    fireEvent.click(await screen.findByRole("button", { name: "Convidar para o grupo" }))

    expect(await screen.findByRole("dialog", { name: "Convidar para o grupo" })).toBeDefined()
  })

  test.each([
    ["owner", ["Admin", "Moderador", "Jogador"]],
    ["admin", ["Moderador", "Jogador"]],
  ] as const)("CA1: the %s chooses among %j", async (role, labels) => {
    open(role)
    const sheet = await openSheet("Igor")

    expect(roles().map((pill) => pill.textContent)).toEqual(labels)
    expect(pressedRole()).toBe("Jogador")
    expect(sheet.getByRole("button", { name: "Desfazer vínculo com o jogador" })).toBeDefined()
    expect(sheet.getByRole("button", { name: "Remover do grupo" })).toBeDefined()
    expect(sheet.queryByRole("button", { name: "Transferir a posse" })).toBeNull()
  })

  test("has no link to undo for who has no player", async () => {
    open("owner")
    const sheet = await openSheet("Guga")

    expect(pressedRole()).toBe("Admin")
    expect(sheet.queryByRole("button", { name: "Desfazer vínculo com o jogador" })).toBeNull()
  })

  test("CA3: the owner can only hand the group over in their own sheet", async () => {
    open("owner")
    const sheet = await openSheet("Rodrigo Ferraz")

    expect(sheet.getAllByRole("button").map((button) => button.textContent)).toEqual(["Transferir a posse", "Fechar"])
  })
})

test("gives the focus back to the row when the sheet is dismissed", async () => {
  open("owner")
  await openSheet("Igor")
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }))

  await noOverlay()
  await waitFor(() => expect(document.activeElement).toBe(row("Igor")))
})

describe("changing the role", () => {
  const PATCH = `PATCH ${pathOf(igor)}`

  test("saves on the tap and says so", async () => {
    const { api } = open("admin", everyone, {
      [PATCH]: () => Response.json(setOnServer(igor, { role: "moderator" })),
    })
    await openSheet("Igor")
    pickRole("Moderador")

    expect(await screen.findByText("Papel de Igor mudou para moderador.")).toBeDefined()
    expect(pressedRole()).toBe("Moderador")
    expect(api.writes()).toEqual([{ route: PATCH, body: { role: "moderator" } }])
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }))
    await noOverlay()
    expect(rows()).toContain("IIgorJogador: IgorModerador")
  })

  test("goes back to the real role when it fails, with the reason in the sheet", async () => {
    open("owner", everyone, {
      [PATCH]: () => refusal(503, "members_busy", "Muita coisa mudando nos membros agora. Tenta de novo."),
    })
    await openSheet("Igor")
    pickRole("Admin")

    expect((await screen.findByRole("alert")).textContent).toContain("Muita coisa mudando nos membros agora.")
    expect(pressedRole()).toBe("Jogador")
  })

  test("sends a double tap once, and nothing else while it runs", async () => {
    let answer: (response: Response) => void = () => {}
    const { api } = open("owner", everyone, { [PATCH]: () => new Promise((resolve) => (answer = resolve)) })
    const sheet = await openSheet("Igor")
    const [admin, moderator] = roles()

    act(() => {
      admin?.click()
      admin?.click()
      moderator?.click()
    })
    await waitFor(() => expect(pressedRole()).toBe("Admin"))
    expect(sheet.getByRole<HTMLButtonElement>("button", { name: "Remover do grupo" }).disabled).toBe(true)
    act(() => answer(Response.json(setOnServer(igor, { role: "admin" }))))

    expect(await screen.findByText("Papel de Igor mudou para admin.")).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { role: "admin" } }])
  })

  test("with the answer lost, trusts what the list says: it was written", async () => {
    open("owner", everyone, {
      [PATCH]: () => {
        setOnServer(igor, { role: "moderator" })
        return lostAnswer()
      },
    })
    await openSheet("Igor")
    pickRole("Moderador")

    expect(await screen.findByText("Papel de Igor mudou para moderador.")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
    expect(pressedRole()).toBe("Moderador")
  })

  test("with the answer lost, trusts what the list says: it was not written", async () => {
    open("owner", everyone, { [PATCH]: lostAnswer })
    await openSheet("Igor")
    pickRole("Moderador")

    expect((await screen.findByRole("alert")).textContent).toContain(OFFLINE)
    expect(pressedRole()).toBe("Jogador")
  })

  test("403: shows the text of the API, closes the sheet, and the actions go away with the lost role", async () => {
    open("admin", everyone, {
      [PATCH]: () => {
        server.role = "player"
        return refusal(403, "forbidden", "Você não tem permissão para isso.")
      },
    })
    await openSheet("Igor")
    pickRole("Moderador")

    expect(await screen.findByText("Você não tem permissão para isso.")).toBeDefined()
    await noOverlay()
    await waitFor(() => expect(within(list()).queryAllByRole("button")).toEqual([]))
    expect(screen.queryByRole("button", { name: "Convidar para o grupo" })).toBeNull()
    expect(rows()).toHaveLength(4)
    expect(document.activeElement).toBe(list())
  })

  test("403 on who became an admin meanwhile: only that row loses its actions", async () => {
    open("admin", everyone, {
      [PATCH]: () => {
        setOnServer(igor, { role: "admin" })
        return refusal(403, "only_owner_manages_admins", "Só o dono mexe em admins.")
      },
    })
    await openSheet("Igor")
    pickRole("Moderador")

    expect(await screen.findByText("Só o dono mexe em admins.")).toBeDefined()
    await noOverlay()
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Igor/ })).toBeNull())
    expect(row("Bia")).toBeDefined()
  })

  test("404: reads the list again without taking the screen away", async () => {
    open("owner", everyone, {
      [PATCH]: () => {
        removeOnServer(igor)
        return refusal(404, "not_found", "Não encontramos o que você procurou.")
      },
    })
    await openSheet("Igor")
    pickRole("Moderador")

    expect(await screen.findByText("Igor não está mais no grupo.")).toBeDefined()
    await noOverlay()
    expect(rows()).toHaveLength(3)
    expect(screen.getByRole("banner").textContent).toBe("Membros3 membros")
    await waitFor(() => expect(document.activeElement).toBe(list()))
  })

  test("404 because the person is out of the group: says it is unavailable", async () => {
    const { api } = open("admin", everyone, {
      [PATCH]: () => {
        api.handlers[LIST] = () => refusal(404, "not_found", "Não encontramos o que você procurou.")
        return refusal(404, "not_found", "Não encontramos o que você procurou.")
      },
    })
    await openSheet("Igor")
    pickRole("Moderador")

    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
  })

  test("of an account without any name", async () => {
    const nameless = memberOf({ name: null })
    open("owner", [rodrigo, nameless], {
      [`PATCH ${pathOf(nameless)}`]: () => Response.json(setOnServer(nameless, { role: "admin" })),
    })
    await openSheet("Sem nome")
    pickRole("Admin")

    expect(await screen.findByText("O papel mudou para admin.")).toBeDefined()
  })
})

test("closes the sheet when a new reading of the list no longer has the person", async () => {
  const { queryClient } = open("owner")
  await openSheet("Igor")
  removeOnServer(igor)
  await act(() => queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "members"] }))

  await noOverlay()
  await waitFor(() => expect(document.activeElement).toBe(list()))
})

test("stays closed when the actions that a new reading took away come back", async () => {
  const { queryClient } = open("admin")
  const readAgain = () => act(() => queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "members"] }))
  await openSheet("Igor")

  setOnServer(igor, { role: "admin" })
  await readAgain()
  await noOverlay()
  setOnServer(igor, { role: "player" })
  await readAgain()

  await waitFor(() => expect(row("Igor")).toBeDefined())
  expect(screen.queryByRole("dialog")).toBeNull()
})

/** The Grupo tab reads the players from the same cache. */
async function readPlayers(queryClient: ReturnType<typeof open>["queryClient"], api: ReturnType<typeof open>["api"]) {
  api.handlers[`GET ${PLAYERS_PATH}`] = () => Response.json({ players: [] })
  const query = playersQuery(SLUG, true)
  await queryClient.fetchQuery(query)
  return () => queryClient.getQueryState(query.queryKey)?.isInvalidated
}

describe("removing", () => {
  const DELETE = `DELETE ${pathOf(igor)}`

  test("asks first, and cancelling changes nothing", async () => {
    const { api } = open("owner")
    const dialog = await ask("Igor", "Remover do grupo")

    expect(dialog.getByRole("heading").textContent).toBe("Remover Igor do grupo?")
    expect(dialog.getByText("A pessoa perde o acesso. O jogador e o histórico ficam.")).toBeDefined()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Remover do grupo"))
    expect(api.writes()).toEqual([])
  })

  test("takes the person off the list, once, and makes the players stale", async () => {
    const { api, queryClient } = open("admin", everyone, {
      [DELETE]: () => {
        removeOnServer(igor)
        return new Response(null, { status: 204 })
      },
    })
    const arePlayersStale = await readPlayers(queryClient, api)
    const dialog = await ask("Igor", "Remover do grupo")
    const confirm = dialog.getByRole("button", { name: "Remover" })
    act(() => {
      confirm.click()
      confirm.click()
    })

    expect(await screen.findByText("Igor saiu do grupo.")).toBeDefined()
    await noOverlay()
    expect(rows()).toHaveLength(3)
    expect(api.writes()).toEqual([{ route: DELETE, body: undefined }])
    expect(arePlayersStale()).toBe(true)
    await waitFor(() => expect(document.activeElement).toBe(list()))
  })

  test("keeps the question open with the reason when it fails", async () => {
    open("owner", everyone, { [DELETE]: lostAnswer })
    const dialog = await ask("Igor", "Remover do grupo")
    fireEvent.click(dialog.getByRole("button", { name: "Remover" }))

    expect((await dialog.findByRole("alert")).textContent).toContain(OFFLINE)
    expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Remover" }).disabled).toBe(false)
  })

  test("with the answer lost and the person gone, is done", async () => {
    open("owner", everyone, {
      [DELETE]: () => {
        removeOnServer(igor)
        return lostAnswer()
      },
    })
    const dialog = await ask("Igor", "Remover do grupo")
    fireEvent.click(dialog.getByRole("button", { name: "Remover" }))

    expect(await screen.findByText("Igor saiu do grupo.")).toBeDefined()
    await noOverlay()
  })

  test("CA3: who became the owner meanwhile stays, with the text of the API", async () => {
    const text = "Não dá para alterar nem remover o dono. Antes, essa pessoa precisa passar o grupo."
    open("admin", everyone, { [DELETE]: () => refusal(409, "owner_is_protected", text) })
    const dialog = await ask("Igor", "Remover do grupo")
    fireEvent.click(dialog.getByRole("button", { name: "Remover" }))

    expect(await screen.findByText(text)).toBeDefined()
    await noOverlay()
    expect(rows()).toHaveLength(4)
  })

  test("names an account that has no name, and shortens an endless one", async () => {
    const nameless = memberOf({ name: null })
    const endless = memberOf({ name: "a".repeat(300) })
    open("owner", [rodrigo, nameless, endless])

    const dialog = await ask("Sem nome", "Remover do grupo")
    expect(dialog.getByRole("heading").textContent).toBe("Remover essa pessoa do grupo?")
    cleanup()

    open("owner", [rodrigo, nameless, endless])
    const other = await ask("a".repeat(300), "Remover do grupo")
    expect(other.getByRole("heading").textContent).toBe(`Remover ${"a".repeat(60)}… do grupo?`)
  })

  test("says that an account without a name left", async () => {
    const nameless = memberOf({ name: null })
    open("owner", [rodrigo, nameless], {
      [`DELETE ${pathOf(nameless)}`]: () => {
        removeOnServer(nameless)
        return new Response(null, { status: 204 })
      },
    })
    const dialog = await ask("Sem nome", "Remover do grupo")
    fireEvent.click(dialog.getByRole("button", { name: "Remover" }))

    expect(await screen.findByText("Essa pessoa saiu do grupo.")).toBeDefined()
  })
})

describe("CA7: who is removed and can come back by the link", () => {
  const CAN_RETURN =
    'Com a aprovação desligada, ela pode voltar pelo link do convite. Para evitar, gere um link novo ou ligue "Aprovar quem entra".'
  const MAY_RETURN =
    "Se a aprovação estiver desligada, ela pode voltar pelo link do convite. Para evitar, gere um link novo."
  const SETTINGS_KEY = ["groups", SLUG, "settings"]
  const approval = (requiresApproval: boolean) => () => Response.json({ ...settings, requiresApproval })
  const notice = (dialog: ReturnType<typeof within>) => dialog.getByRole("status").textContent

  test("with the approval off, says so and how to avoid it", async () => {
    open("owner", everyone, { [SETTINGS]: approval(false) })
    const dialog = await ask("Igor", "Remover do grupo")

    await waitFor(() => expect(notice(dialog)).toBe(CAN_RETURN))
    expect(dialog.getByText("A pessoa perde o acesso. O jogador e o histórico ficam.")).toBeDefined()
  })

  test("with the approval on, says nothing", async () => {
    const { queryClient } = open("owner", everyone, { [SETTINGS]: approval(true) })
    const dialog = await ask("Igor", "Remover do grupo")

    await waitFor(() => expect(queryClient.getQueryData(SETTINGS_KEY)).toBeDefined())
    expect(notice(dialog)).toBe("")
  })

  test("without knowing the approval, says when it can happen", async () => {
    open("owner", everyone, { [SETTINGS]: () => refusal(400, "bad_request", "O pedido veio com dados inválidos.") })
    const dialog = await ask("Igor", "Remover do grupo")

    await waitFor(() => expect(notice(dialog)).toBe(MAY_RETURN))
  })

  test("removes without waiting for the reading", async () => {
    const DELETE = `DELETE ${pathOf(igor)}`
    const { api } = open("owner", everyone, {
      [SETTINGS]: () => new Promise(() => {}),
      [DELETE]: () => {
        removeOnServer(igor)
        return new Response(null, { status: 204 })
      },
    })
    const dialog = await ask("Igor", "Remover do grupo")

    expect(notice(dialog)).toBe("")
    fireEvent.click(dialog.getByRole("button", { name: "Remover" }))

    expect(await screen.findByText("Igor saiu do grupo.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([DELETE])
  })

  /** What a screen reader says of the question as it opens. */
  const descriptionOf = (dialog: HTMLElement) =>
    document.getElementById(dialog.getAttribute("aria-describedby") ?? "")?.textContent

  test("is read as the sheet opens, and is already in the question when it comes up", async () => {
    const { queryClient } = open("owner", everyone, { [SETTINGS]: approval(false) })
    const sheet = await openSheet("Igor")
    await waitFor(() => expect(queryClient.getQueryData(SETTINGS_KEY)).toBeDefined())

    press(sheet.getByRole("button", { name: "Remover do grupo" }))

    expect(descriptionOf(screen.getByRole("alertdialog"))).toContain(CAN_RETURN)
  })

  test("reads again when it asks, and follows what changed", async () => {
    const { api, queryClient } = open("owner", everyone, { [SETTINGS]: approval(true) })
    const sheet = await openSheet("Igor")
    await waitFor(() => expect(queryClient.getQueryData(SETTINGS_KEY)).toBeDefined())

    api.handlers[SETTINGS] = approval(false)
    press(sheet.getByRole("button", { name: "Remover do grupo" }))
    const dialog = within(await screen.findByRole("alertdialog"))

    await waitFor(() => expect(notice(dialog)).toBe(CAN_RETURN))
  })

  test("does not trust a reading from before the sheet", async () => {
    let answer: (response: Response) => void = () => {}
    const { queryClient } = open("owner", everyone, { [SETTINGS]: () => new Promise((resolve) => (answer = resolve)) })
    queryClient.setQueryData(SETTINGS_KEY, { ...settings, requiresApproval: false })
    const dialog = await ask("Igor", "Remover do grupo")

    expect(notice(dialog)).toBe("")
    await act(async () => answer(Response.json(settings)))
    await waitFor(() => expect(queryClient.getQueryData(SETTINGS_KEY)).toEqual(settings))
    expect(notice(dialog)).toBe("")
  })

  test("the other question does not warn, and handing the group over does not read the approval", async () => {
    const { api } = open("owner", everyone, { [SETTINGS]: approval(false) })
    await askTransferTo("Guga")
    expect(api.reads().map(({ route }) => route)).not.toContain(SETTINGS)
    cleanup()

    open("owner", everyone, { [SETTINGS]: approval(false) })
    const dialog = await ask("Igor", "Desfazer vínculo com o jogador")
    expect(dialog.queryByRole("status")).toBeNull()
  })
})

describe("undoing the link with the player", () => {
  const UNLINK = `DELETE ${pathOf(igor)}/player`
  const ACTION = "Desfazer vínculo com o jogador"

  test("asks first, and cancelling changes nothing", async () => {
    const { api } = open("owner")
    const dialog = await ask("Igor", ACTION)

    expect(dialog.getByRole("heading").textContent).toBe("Desvincular a conta de Igor do jogador Igor?")
    expect(dialog.getByText("A conta continua no grupo, sem jogador.")).toBeDefined()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    expect(api.writes()).toEqual([])
  })

  test("leaves the account without a player, and makes the players stale", async () => {
    const { api, queryClient } = open("admin", everyone, {
      [UNLINK]: () => Response.json(setOnServer(igor, { player: null })),
    })
    const arePlayersStale = await readPlayers(queryClient, api)
    const dialog = await ask("Igor", ACTION)
    fireEvent.click(dialog.getByRole("button", { name: "Desvincular" }))

    expect(await screen.findByText("Conta de Igor desvinculada.")).toBeDefined()
    await noOverlay()
    expect(rows()).toContain("IIgorSem jogador vinculadoJogador")
    expect(api.writes()).toEqual([{ route: UNLINK, body: undefined }])
    expect(arePlayersStale()).toBe(true)
    await waitFor(() => expect(document.activeElement).toBe(row("Igor")))
  })
})

describe("handing the group over", () => {
  /** The API with the group already handed over. */
  function handOver(): Member {
    setOnServer(rodrigo, { role: "admin" })
    server.role = "admin"
    return setOnServer(guga, { role: "owner" })
  }

  test("CA3: asks who, confirms, and cancelling changes nothing", async () => {
    const { api } = open("owner")
    const dialog = await askTransferTo("Guga")

    expect(dialog.getByRole("heading").textContent).toBe("Passar o grupo para Guga?")
    expect(
      dialog.getByText("Guga passa a ter a posse do Racha do Bolinha, e você fica como admin. Só essa pessoa pode devolver.")
    ).toBeDefined()
    fireEvent.click(dialog.getByRole("button", { name: "Cancelar" }))

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement?.textContent).toContain("Guga"))
    expect(api.writes()).toEqual([])
  })

  test("offers only who is still in the group when the list is read again", async () => {
    const { queryClient } = open("owner")
    const sheet = await openSheet("Rodrigo Ferraz")
    fireEvent.click(sheet.getByRole("button", { name: "Transferir a posse" }))
    expect(sheet.getByText("Escolha quem vai ficar com a posse do grupo.")).toBeDefined()
    expect(sheet.getAllByRole("listitem")).toHaveLength(3)

    removeOnServer(guga)
    await act(() => queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "members"] }))

    await waitFor(() => expect(sheet.getAllByRole("listitem")).toHaveLength(2))
  })

  test("404: who was chosen has just left", async () => {
    open("owner", everyone, {
      [TRANSFER]: () => {
        removeOnServer(guga)
        return refusal(404, "not_found", "Não encontramos o que você procurou.")
      },
    })
    const dialog = await askTransferTo("Guga")
    fireEvent.click(dialog.getByRole("button", { name: "Passar o grupo" }))

    expect(await screen.findByText("Guga não está mais no grupo.")).toBeDefined()
    await noOverlay()
    expect(rows()).toHaveLength(3)
    expect(row("Rodrigo Ferraz")).toBeDefined()
  })

  test("409: who was chosen already owns another group, and the list stays as it was", async () => {
    open("owner", everyone, {
      [TRANSFER]: () => refusal(409, "already_owns_group", "Essa pessoa já é dona de outro grupo"),
    })
    await screen.findByText("Guga")
    const before = rows()
    const dialog = await askTransferTo("Guga")
    fireEvent.click(dialog.getByRole("button", { name: "Passar o grupo" }))

    expect(await screen.findByText("Essa pessoa já é dona de outro grupo")).toBeDefined()
    await noOverlay()
    expect(rows()).toEqual(before)
    expect(row("Rodrigo Ferraz")).toBeDefined()
  })

  test("shows the screen of an admin afterwards, even before the access is read again", async () => {
    const { api } = open("owner", everyone, {
      [TRANSFER]: () => Response.json(handOver()),
      [GROUPS]: () => new Promise(() => {}),
    })
    const dialog = await askTransferTo("Guga")
    fireEvent.click(dialog.getByRole("button", { name: "Passar o grupo" }))

    expect(await screen.findByText("O grupo passou para Guga.")).toBeDefined()
    await noOverlay()
    expect(api.writes()).toEqual([{ route: TRANSFER, body: { memberId: guga.id } }])
    expect(within(list()).getAllByRole("button").map((opener) => opener.textContent)).toEqual([
      "BBiaSem jogador vinculadoModerador",
      "IIgorJogador: IgorJogador",
    ])
    await waitFor(() => expect(document.activeElement).toBe(list()))
    await openSheet("Igor")
    expect(roles().map((pill) => pill.textContent)).toEqual(["Moderador", "Jogador"])
  })

  /** How many times the group itself was read; the stub does not record these calls. */
  const groupReads = (queryClient: ReturnType<typeof open>["queryClient"]) =>
    queryClient.getQueryState(["groups", SLUG])?.dataUpdateCount ?? 0
  const accessReads = (api: ReturnType<typeof open>["api"]) => api.reads().filter(({ route }) => route === GROUPS).length

  async function handOverToGuga() {
    const dialog = await askTransferTo("Guga")
    fireEvent.click(dialog.getByRole("button", { name: "Passar o grupo" }))
    return dialog
  }

  test("reads the access and the group again afterwards", async () => {
    const { api, queryClient } = open("owner", everyone, { [TRANSFER]: () => Response.json(handOver()) })
    await screen.findByText("Guga")
    await waitFor(() => expect(groupReads(queryClient)).toBe(1))
    const accessBefore = accessReads(api)
    await handOverToGuga()

    await screen.findByText("O grupo passou para Guga.")
    await waitFor(() => expect(accessReads(api)).toBe(accessBefore + 1))
    await waitFor(() => expect(groupReads(queryClient)).toBe(2))
  })

  test("without knowing whether it was done, reads the access and the group again, and the old role goes away", async () => {
    const { api, queryClient } = open("owner", everyone, {
      [TRANSFER]: () => {
        handOver()
        api.handlers[LIST] = () => refusal(400, "bad_request", "O pedido veio com dados inválidos.")
        return lostAnswer()
      },
    })
    await screen.findByText("Guga")
    await waitFor(() => expect(groupReads(queryClient)).toBe(1))
    await handOverToGuga()

    await noOverlay()
    expect(screen.queryByRole("button", { name: /^Rodrigo/ })).toBeNull()
    expect(row("Igor")).toBeDefined()
    await waitFor(() => expect(groupReads(queryClient)).toBe(2))
  })

  test("refused because the session is over, does not take the screen away", async () => {
    const { api } = open("owner", everyone, {
      [TRANSFER]: () => refusal(401, "unauthorized", "Entre para continuar."),
    })
    await screen.findByText("Guga")
    const accessBefore = accessReads(api)
    const dialog = await handOverToGuga()

    expect((await dialog.findByRole("alert")).textContent).toContain("Entre para continuar.")
    expect(accessReads(api)).toBe(accessBefore)
    expect(screen.getByRole("alertdialog")).toBeDefined()
  })

  test("with the answer lost, sees in the list that it was done", async () => {
    open("owner", everyone, {
      [TRANSFER]: () => {
        handOver()
        return lostAnswer()
      },
    })
    const dialog = await askTransferTo("Guga")
    fireEvent.click(dialog.getByRole("button", { name: "Passar o grupo" }))

    expect(await screen.findByText("O grupo passou para Guga.")).toBeDefined()
    await noOverlay()
    expect(screen.queryByRole("button", { name: /^Rodrigo/ })).toBeNull()
  })

  test("to an account without any name", async () => {
    open("owner", [rodrigo, memberOf({ name: null })])
    const dialog = await askTransferTo("Sem nome")

    expect(dialog.getByRole("heading").textContent).toBe("Passar o grupo para essa pessoa?")
    expect(
      dialog.getByText("Essa pessoa passa a ter a posse do Racha do Bolinha, e você fica como admin. Só ela pode devolver.")
    ).toBeDefined()
  })
})

describe("when somebody else signed in on another tab", () => {
  const confirm = async (question: Promise<Awaited<ReturnType<typeof ask>>>, label: string) =>
    fireEvent.click((await question).getByRole("button", { name: label }))

  test.each([
    ["changes no role", () => openSheet("Bia").then(() => pickRole("Admin")), "O papel não mudou."],
    ["unlinks nobody", () => confirm(ask("Igor", "Desfazer vínculo com o jogador"), "Desvincular"), "O vínculo não foi desfeito."],
    ["removes nobody", () => confirm(ask("Igor", "Remover do grupo"), "Remover"), "Ninguém foi removido do grupo."],
    ["transfers to nobody", () => confirm(askTransferTo("Guga"), "Passar o grupo"), "O grupo não foi transferido."],
  ])("%s", async (_, tap, unsaved) => {
    const { api, queryClient } = open("owner")
    await screen.findByText("Bia")
    await signInOnAnotherTab({ queryClient, ...api, getSession: authClient.getSession })
    await tap()

    await expectChangeNotice(unsaved)
    expect(api.writes()).toEqual([])
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("a transfer on its way does not change the role that they have", async () => {
    let answer: (response: Response) => void = () => {}
    const { api, queryClient } = open("owner", everyone, { [TRANSFER]: () => new Promise((resolve) => (answer = resolve)) })
    await screen.findByText("Bia")
    await signInOnAnotherTab({ queryClient, ...api, getSession: authClient.getSession })
    vi.mocked(authClient.getSession).mockResolvedValueOnce({ data: SESSION, error: null })
    await confirm(askTransferTo("Guga"), "Passar o grupo")
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await comeBackToTab(queryClient)
    api.handlers[GROUPS] = () => new Promise(() => {})
    answer(Response.json({ ...guga, role: "owner" }))
    await act(settle)

    const access = queryClient.getQueryData(accessQuery.queryKey)
    expect(access?.status === "signed_in" && access.groups.find(({ slug }) => slug === SLUG)?.role).toBe("owner")
    expect(screen.queryByText(/O grupo passou/)).toBeNull()
  })
})

test.each([
  ["the role", () => openSheet("Bia").then(() => pickRole("Admin"))],
  [
    "the removal",
    async () => fireEvent.click((await ask("Igor", "Remover do grupo")).getByRole("button", { name: "Remover" })),
  ],
])("with the session over before %s is sent, says so and changes nothing", async (_, tap) => {
  const { api } = open("owner")
  await screen.findByText("Bia")
  vi.mocked(authClient.getSession).mockResolvedValue({ data: null, error: null })
  await tap()

  expect((await screen.findByRole("alert")).textContent).toBe(
    "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."
  )
  expect(api.writes()).toEqual([])
})
