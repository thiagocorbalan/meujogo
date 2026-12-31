import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, PlayerWithAttributes } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { iconPath } from "@meujogo/ui/icons"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { PLAYERS_PATH, playerOf, refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { comeBackToTab, expectChangeNotice, OTHER_SESSION, settle, signInOnAnotherTab } from "../../../../../../../features/access/test-support"
import { playerAttributesQuery } from "../../../../../../../features/players/player-queries"
import { ACCESS_QUERY_KEY } from "../../../../../../../lib/query-client"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "players"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const LIST = `GET ${PLAYERS_PATH}`
const OFFLINE = "Sem conexão. Tenta de novo em instantes."

const marcao = playerOf({ name: "Marcos Paulo", nickname: "Marcão", position: "goalkeeper", elo: 1342 })
const lucao = playerOf({ name: "Lucas Andrade", nickname: "Lucão", elo: 1211, hasAccount: true })
const rodrigo = playerOf({ name: "Rodrigo Ferraz", elo: 1287, hasAccount: true, isMe: true })
const igor = playerOf({ name: "Igor", type: "guest", elo: 1098 })
const caio = playerOf({ name: "Caio Lemos", status: "inactive", elo: 1154 })
const everyone = [caio, igor, lucao, marcao, rodrigo]

beforeEach(() => {
  navigation.slug = SLUG
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
  URL.createObjectURL = vi.fn(() => "blob:preview")
  URL.revokeObjectURL = vi.fn()
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

/** The API with a list that the writes of the test can change. */
function openList(role: GroupRole, players: PlayerWithAttributes[] = everyone, handlers: Parameters<typeof stubApi>[0] = {}) {
  const api = stubApi({ [LIST]: () => Response.json({ players }), ...handlers })
  const queryClient = renderInGroup(<Page />, role)
  return { api, queryClient }
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent)
const type = (label: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } })
const textbox = (label: string) => screen.getByRole<HTMLInputElement>("textbox", { name: label })
/** The error linked to the field, or null when the field is not marked as wrong. */
function errorOf(label: string) {
  const input = textbox(label)
  if (input.getAttribute("aria-invalid") !== "true") return null
  return document.getElementById(input.getAttribute("aria-describedby") ?? "")?.textContent
}
const pressed = (group: string) =>
  within(screen.getByRole("group", { name: group }))
    .queryAllByRole("button", { pressed: true })
    .map((option) => option.textContent)

async function openPlayer(name: RegExp) {
  fireEvent.click(await screen.findByRole("button", { name }))
  return within(await screen.findByRole("dialog"))
}

async function openNewPlayer() {
  await screen.findAllByRole("listitem")
  click("Novo jogador")
  return within(await screen.findByRole("dialog", { name: "Novo jogador" }))
}

describe("the list", () => {
  test("splits goalkeepers from the field, with each one's position, type, account and ELO", async () => {
    openList("owner")

    expect(await screen.findByText("Marcão")).toBeDefined()
    expect(screen.getByRole("heading", { level: 1, name: "Jogadores" })).toBeDefined()
    expect(screen.getByRole("banner").textContent).toBe("Jogadores4 ativos")
    expect(screen.getAllByRole("heading", { level: 2 }).map((title) => title.textContent)).toEqual(["Goleiros", "Linha"])
    expect(rows()).toEqual([
      "MMarcãoGoleiro · ELO 1342 · Sem conta",
      "IIgorELO 1098 · Sem contaConvidado",
      "LLucãoELO 1211",
      "RFRodrigo FerrazVocê · ELO 1287",
    ])
    expect(screen.getByText("Rodrigo Ferraz").closest("li")?.dataset.self).toBe("true")
  })

  test("filters by status, with the count of each one", async () => {
    openList("owner")
    await screen.findByText("Marcão")

    expect(within(screen.getByRole("group", { name: "Filtrar jogadores" })).getAllByRole("button").map((pill) => pill.textContent)).toEqual([
      "Ativos 4",
      "Lesionados 0",
      "Inativos 1",
    ])
    click("Inativos 1")
    expect(rows()).toEqual(["CLCaio LemosELO 1154 · Sem conta"])
    click("Lesionados 0")
    expect(screen.getByText("Nenhum jogador lesionado.")).toBeDefined()
  })

  test("searches by name or nickname, without accents", async () => {
    openList("owner")
    await screen.findByText("Marcão")
    const search = screen.getByRole("searchbox", { name: "Buscar jogador" })

    fireEvent.change(search, { target: { value: "lucao" } })
    expect(rows()).toHaveLength(1)

    fireEvent.change(search, { target: { value: "zico" } })
    expect(screen.getByText("Ninguém com esse nome.")).toBeDefined()
  })

  test("offers the batch when nobody is registered yet", async () => {
    openList("admin", [])

    expect(await screen.findByText("Ninguém cadastrado ainda.")).toBeDefined()
    expect(screen.getByRole("link", { name: "Adicionar jogadores" }).getAttribute("href")).toBe(`/g/${SLUG}/manage/players/new?batch`)
    expect(screen.queryByRole("searchbox")).toBeNull()
  })

  test("shows that it is loading", () => {
    openList("owner", [], { [LIST]: () => new Promise(() => {}) })

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.getByRole("heading", { level: 1, name: "Jogadores" })).toBeDefined()
  })

  test("shows the failure and loads again on request", async () => {
    const { api } = openList("owner", everyone, { [LIST]: () => refusal(400, "bad_request", "O pedido veio com dados inválidos.") })

    expect((await screen.findByRole("alert")).textContent).toContain(OFFLINE)
    api.handlers[LIST] = () => Response.json({ players: everyone })
    click("Tentar de novo")

    expect(await screen.findByText("Marcão")).toBeDefined()
  })

  test("says the group is unavailable when it is not the person's, and when the API stops finding it", async () => {
    openList("owner", everyone, { [LIST]: () => refusal(404, "not_found", "Não encontramos o que você procurou.") })
    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
    cleanup()

    navigation.slug = "de-outra-pessoa"
    const elsewhere = "GET /groups/de-outra-pessoa"
    const { api } = openList("owner", everyone, { [elsewhere]: () => refusal(404, "not_found", "Não encontramos o que você procurou.") })
    expect(await screen.findByRole("heading", { name: "Este grupo está indisponível." })).toBeDefined()
    expect(screen.getByRole("button", { name: "Ver meus grupos" })).toBeDefined()
    expect(api.reads().map(({ route }) => route).filter((route) => route !== "GET /groups")).toEqual([elsewhere])
  })

  test("shows a person in place of the initials when the name has none", async () => {
    openList("owner", [playerOf({ name: "🔥" })])

    const row = (await screen.findByText("🔥")).closest("li")
    expect(row?.querySelector("svg path")?.getAttribute("d")).toBe(iconPath("account"))
  })

  test("has no bottom navigation over it", async () => {
    openList("owner")
    await screen.findByText("Marcão")

    expect(screen.queryByRole("navigation")).toBeNull()
  })

  test("goes back to the group management", async () => {
    openList("owner")
    await screen.findByText("Marcão")

    click("Voltar")

    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage`)
  })

  test.each(["moderator", "player"] as const)("CA4: the %s reads the list without actions and without attributes", async (role) => {
    const { queryClient } = openList(role)
    await screen.findByText("Marcão")

    expect(screen.queryByRole("button", { name: "Novo jogador" })).toBeNull()
    expect(screen.queryByRole("button", { name: /Lucão/ })).toBeNull()
    const cached = JSON.stringify(queryClient.getQueriesData({ queryKey: ["groups", SLUG, "players"] }))
    expect(cached).toContain("Lucas Andrade")
    expect(cached).not.toMatch(/skill|fieldPosition|pace|attributesRatedAt/)
  })

  test.each([
    ["owner", 1],
    ["admin", 1],
    ["moderator", 0],
    ["player", 0],
  ] as const)("offers the rating of everyone to who manages: %s", async (role, count) => {
    openList(role)
    await screen.findByText("Marcão")

    const links = screen.queryAllByRole("link", { name: "Avaliar atributos" })
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      Array.from({ length: count }, () => `/g/${SLUG}/manage/players/ratings`)
    )
  })

  test("drops the attributes from the cache when the role is lost", async () => {
    const { queryClient } = openList("admin")
    await screen.findByText("Marcão")
    const signedIn = queryClient.getQueryData<object>(["access"])

    act(() => void queryClient.setQueryData(["access"], { ...signedIn, groups: groupsAs("player") }))

    await waitFor(() => expect(screen.queryByRole("button", { name: "Novo jogador" })).toBeNull())
    expect(queryClient.getQueryData(["groups", SLUG, "players", "with-attributes"])).toBeUndefined()
  })

  test("does not offer the batch to who cannot register", async () => {
    openList("player", [])

    expect(await screen.findByText("Ninguém cadastrado ainda.")).toBeDefined()
    expect(screen.queryByRole("link", { name: "Adicionar jogadores" })).toBeNull()
  })
})

describe("a new player", () => {
  const CREATE = `POST ${PLAYERS_PATH}`
  const dudu = playerOf({ name: "Dudu" })
  const PHOTO = `PUT ${PLAYERS_PATH}/${dudu.id}/photo`

  test("CA1: is created with only the name, and shows up in the list", async () => {
    const players = [lucao]
    const { api } = openList("admin", players, {
      [CREATE]: () => {
        players.push(dudu)
        return Response.json(dudu, { status: 201 })
      },
    })
    await openNewPlayer()

    type("Nome", "Dudu")
    click("Adicionar")

    expect(await screen.findByText("Dudu está no grupo.")).toBeDefined()
    expect(await screen.findByRole("button", { name: /^Dudu/ })).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(api.writes()).toEqual([
      { route: CREATE, body: { name: "Dudu", nickname: null, position: "outfield", type: "regular" } },
    ])
  })

  test("asks for the name, linked to the field", async () => {
    const { api } = openList("admin")
    await openNewPlayer()

    type("Nome", "   ")
    click("Adicionar")

    const alert = screen.getByRole("alert")
    const name = screen.getByRole("textbox", { name: "Nome" })
    expect(alert.textContent).toBe("Dá um nome para o jogador.")
    expect(name.getAttribute("aria-describedby")).toBe(alert.id)
    expect(document.activeElement).toBe(name)
    expect(api.writes()).toEqual([])
  })

  test("shows each text over the maximum in its own field, whole, and sends nothing", async () => {
    const { api } = openList("admin")
    await openNewPlayer()

    type("Nome", "a".repeat(61))
    type("Apelido", "b".repeat(31))
    click("Adicionar")

    expect(errorOf("Nome")).toBe("O nome tem no máximo 60 caracteres.")
    expect(errorOf("Apelido")).toBe("O apelido tem no máximo 30 caracteres.")
    expect(document.activeElement).toBe(textbox("Nome"))
    expect(textbox("Nome").value).toBe("a".repeat(61))
    expect(textbox("Apelido").value).toBe("b".repeat(31))
    expect(api.writes()).toEqual([])
  })

  test("takes the focus to the nickname when only it is wrong, and creates once it fits", async () => {
    const { api } = openList("admin", everyone, { [CREATE]: () => Response.json(dudu, { status: 201 }) })
    await openNewPlayer()

    type("Nome", "🔥".repeat(60))
    type("Apelido", "b".repeat(31))
    click("Adicionar")

    expect(errorOf("Nome")).toBeNull()
    expect(document.activeElement).toBe(textbox("Apelido"))
    expect(api.writes()).toEqual([])

    type("Apelido", "b".repeat(30))
    click("Adicionar")
    expect(errorOf("Apelido")).toBeNull()
    await waitFor(() => expect(api.writes()[0]?.body).toMatchObject({ name: "🔥".repeat(60), nickname: "b".repeat(30) }))
  })

  test("CA5: starts without a rating, and sends only the level that was chosen", async () => {
    const { api } = openList("admin", everyone, { [CREATE]: () => Response.json(dudu, { status: 201 }) })
    await openNewPlayer()
    expect(pressed("Atributos de jogo")).toEqual([])

    type("Nome", "Dudu")
    click("Goleiro")
    click("Convidado")
    click("Alta")
    click("Adicionar")

    await waitFor(() =>
      expect(api.writes()[0]?.body).toEqual({
        name: "Dudu",
        nickname: null,
        position: "goalkeeper",
        type: "guest",
        skill: "high",
      })
    )
  })

  test("sends the photo once the player exists", async () => {
    const { api } = openList("admin", everyone, {
      [CREATE]: () => Response.json(dudu, { status: 201 }),
      [PHOTO]: () => Response.json({ avatarUrl: "https://api.test/uploads/a.webp" }),
    })
    const sheet = await openNewPlayer()

    type("Nome", "Dudu")
    const photo = new File(["foto"], "dudu.jpg", { type: "image/jpeg" })
    fireEvent.change(sheet.getByLabelText(/^Foto/), { target: { files: [photo] } })
    click("Adicionar")

    expect(await screen.findByText("Dudu está no grupo.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([CREATE, PHOTO])
    expect((api.writes()[1]?.body as FormData).get("file")).toEqual(photo)
  })

  test("CA6: keeps the player and says so when only the photo is refused", async () => {
    openList("admin", everyone, {
      [CREATE]: () => Response.json(dudu, { status: 201 }),
      [PHOTO]: () => refusal(400, "invalid_image", "Só imagem, até 5 MB."),
    })
    const sheet = await openNewPlayer()

    type("Nome", "Dudu")
    fireEvent.change(sheet.getByLabelText(/^Foto/), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } })
    click("Adicionar")

    expect(await screen.findByText("Dudu está no grupo, mas a foto não subiu.")).toBeDefined()
    expect(screen.getByText("Só imagem, até 5 MB.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test("keeps what was typed when the API refuses", async () => {
    openList("admin", everyone, { [CREATE]: () => refusal(500, "internal_error", "Algo deu errado do nosso lado.") })
    await openNewPlayer()

    type("Nome", "Dudu")
    click("Adicionar")

    expect((await screen.findByRole("alert")).textContent).toBe("Algo deu errado do nosso lado.")
    expect(screen.queryByRole("button", { name: "Ver a lista" })).toBeNull()
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Nome" }).value).toBe("Dudu")
  })

  test("asks to check the list, already read again, when the answer of the API is lost", async () => {
    const players = [lucao]
    openList("admin", players, {
      [CREATE]: () => {
        players.push(dudu)
        return Promise.reject(new TypeError("Failed to fetch"))
      },
    })
    await openNewPlayer()

    type("Nome", "Dudu")
    click("Adicionar")

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Não deu para confirmar se Dudu entrou. Confira a lista antes de tentar de novo."
    )
    click("Ver a lista")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(screen.getByRole("button", { name: /^Dudu/ })).toBeDefined()
  })

  test("leads to the batch", async () => {
    openList("admin")
    const sheet = await openNewPlayer()

    expect(sheet.getByRole("link", { name: "Adicionar vários de uma vez" }).getAttribute("href")).toBe(
      `/g/${SLUG}/manage/players/new?batch`
    )
  })
})

describe("editing a player", () => {
  const PATCH = `PATCH ${PLAYERS_PATH}/${lucao.id}`
  const PHOTO = `PUT ${PLAYERS_PATH}/${lucao.id}/photo`
  const RATED_AT = "2026-12-26T20:00:00.000Z"

  test("CA5: changing only the nickname sends only the nickname, never the attributes", async () => {
    const { api } = openList("admin", everyone, { [PATCH]: () => Response.json({ ...lucao, nickname: "Lucaço" }) })
    await openPlayer(/^Lucão/)
    expect(screen.getByRole("dialog", { name: "Lucão" })).toBeDefined()

    type("Apelido", "Lucaço")
    click("Salvar")

    expect(await screen.findByText("Cadastro de Lucaço atualizado.")).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { nickname: "Lucaço" } }])
  })

  test("an emptied nickname is removed", async () => {
    const { api } = openList("admin", everyone, { [PATCH]: () => Response.json({ ...lucao, nickname: null }) })
    await openPlayer(/^Lucão/)

    type("Apelido", " ")
    click("Salvar")

    await waitFor(() => expect(api.writes()).toEqual([{ route: PATCH, body: { nickname: null } }]))
  })

  describe("with a name and a nickname from before the maximums", () => {
    const old = { ...lucao, name: "a".repeat(80), nickname: "b".repeat(40) }

    test.each([
      ["position", () => click("Goleiro"), { position: "goalkeeper" }],
      ["type", () => click("Convidado"), { type: "guest" }],
      ["nickname", () => type("Apelido", "Lucaço"), { nickname: "Lucaço" }],
      ["name", () => type("Nome", "Lucas"), { name: "Lucas" }],
    ])("changes the %s without touching the rest", async (_, change, body) => {
      const { api } = openList("admin", [old], { [PATCH]: () => Response.json({ ...old, ...body }) })
      await openPlayer(/^b+/)

      change()
      click("Salvar")

      await waitFor(() => expect(api.writes()).toEqual([{ route: PATCH, body }]))
    })

    test("changes the photo", async () => {
      const { api } = openList("admin", [old], { [PHOTO]: () => Response.json({ avatarUrl: "https://api.test/uploads/a.webp" }) })
      const sheet = await openPlayer(/^b+/)

      fireEvent.change(sheet.getByLabelText(/^Foto/), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } })
      click("Salvar")

      await waitFor(() => expect(api.writes().map(({ route }) => route)).toEqual([PHOTO]))
    })

    test("refuses another long name, and accepts the old one back", async () => {
      const { api } = openList("admin", [old])
      await openPlayer(/^b+/)

      type("Nome", "c".repeat(61))
      click("Salvar")
      expect(errorOf("Nome")).toBe("O nome tem no máximo 60 caracteres.")
      expect(errorOf("Apelido")).toBeNull()

      type("Nome", `${old.name} `)
      click("Salvar")
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
      expect(api.writes()).toEqual([])
    })
  })

  test("saving without a change closes the sheet and asks nothing of the API", async () => {
    const { api } = openList("admin")
    await openPlayer(/^Lucão/)

    click("Salvar")

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(api.writes()).toEqual([])
  })

  test("CA5: confirming the middle level rates the player, and the note goes away", async () => {
    const { api } = openList("admin", everyone, { [PATCH]: () => Response.json({ ...lucao, attributesRatedAt: RATED_AT }) })
    const sheet = await openPlayer(/^Lucão/)
    expect(sheet.getByText("Sem avaliação")).toBeDefined()
    expect(pressed("Atributos de jogo")).toEqual(["Média", "Meio", "Normal"])

    type("Apelido", "Lucaço")
    click("Salvar atributos")

    expect(await screen.findByText("Atributos salvos.")).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { skill: "medium", fieldPosition: "midfield", pace: "medium" } }])
    expect(sheet.queryByText("Sem avaliação")).toBeNull()
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Apelido" }).value).toBe("Lucaço")
  })

  test("saving with only a changed attribute sends nothing and says what is missing", async () => {
    const { api } = openList("admin", everyone, { [PATCH]: () => Response.json({ ...lucao, skill: "high", attributesRatedAt: RATED_AT }) })
    await openPlayer(/^Lucão/)

    click("Alta")
    click("Salvar")

    expect(screen.getByRole("alert").textContent).toBe("Os atributos mudaram. Falta tocar em Salvar atributos.")
    expect(screen.queryByText("Cadastro de Lucão atualizado.")).toBeNull()
    expect(api.writes()).toEqual([])

    click("Salvar atributos")
    expect(await screen.findByText("Atributos salvos.")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test.each([
    ["is only busy", 503, "image_busy", "Tenta de novo."],
    ["has had too many requests", 429, "rate_limited", "Muitas tentativas. Espera um pouco."],
  ])("keeps the photo to try again when the API %s", async (_, status, code, message) => {
    const { api } = openList("admin", everyone, { [PHOTO]: () => refusal(status, code, message) })
    const sheet = await openPlayer(/^Lucão/)
    fireEvent.change(sheet.getByLabelText(/^Foto/), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } })

    click("Salvar")
    expect((await screen.findByRole("alert")).textContent).toBe(message)
    click("Salvar")

    await waitFor(() => expect(api.writes().map(({ route }) => route)).toEqual([PHOTO, PHOTO]))
  })

  test("stays open after saving while a changed attribute was not saved", async () => {
    openList("admin", everyone, { [PATCH]: () => Response.json({ ...lucao, nickname: "Lucaço" }) })
    await openPlayer(/^Lucão/)

    click("Alta")
    type("Apelido", "Lucaço")
    click("Salvar")

    expect(await screen.findByText("Cadastro de Lucaço atualizado.")).toBeDefined()
    expect(screen.getByRole("alert").textContent).toBe("Os atributos mudaram. Falta tocar em Salvar atributos.")
    expect(pressed("Habilidade")).toEqual(["Alta"])
  })

  test("CA6: shows the refused photo in the field, and keeps the rest that was saved", async () => {
    const { api } = openList("admin", everyone, {
      [PATCH]: () => Response.json({ ...lucao, nickname: "Lucaço" }),
      [PHOTO]: () => refusal(413, "image_too_large", "Só imagem, até 5 MB."),
    })
    const sheet = await openPlayer(/^Lucão/)

    type("Apelido", "Lucaço")
    fireEvent.change(sheet.getByLabelText(/^Foto/), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } })
    click("Salvar")

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Só imagem, até 5 MB.")
    expect(sheet.getByLabelText(/^Foto/).getAttribute("aria-describedby")).toBe(alert.id)

    click("Salvar")
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(api.writes().map(({ route }) => route)).toEqual([PATCH, PHOTO])
  })

  test("does not close while saving", async () => {
    openList("admin", everyone, { [PATCH]: () => new Promise(() => {}) })
    await openPlayer(/^Lucão/)
    type("Apelido", "Lucaço")
    click("Salvar")
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-busy")).toBe("true"))

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" })

    expect(screen.getByRole("dialog")).toBeDefined()
  })

  test.each([
    [409, "goalkeeper_limit_in_game", "O jogo de 05/01 às 20h já tem o máximo de 2 goleiros."],
    [503, "session_busy", "Muita gente mexendo neste jogo agora. Tenta de novo."],
  ])("RN-036: a goalkeeper refused with a %i %s keeps the sheet and what was typed", async (status, code, message) => {
    const { api } = openList("admin", everyone, { [PATCH]: () => refusal(status, code, message) })
    await openPlayer(/^Lucão/)
    type("Apelido", "Lucaço")
    click("Goleiro")
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toBe(message)
    // The list is read again after a refusal, and does not take the edit away.
    await waitFor(() => expect(api.reads()).toHaveLength(2))
    expect(screen.getByRole("dialog", { name: "Lucão" })).toBeDefined()
    expect(textbox("Apelido").value).toBe("Lucaço")
    expect(pressed("Posição")).toEqual(["Goleiro"])

    api.handlers[PATCH] = () => Response.json({ ...lucao, nickname: "Lucaço" })
    click("Linha")
    click("Salvar")
    expect(await screen.findByText("Cadastro de Lucaço atualizado.")).toBeDefined()
    expect(api.writes().map(({ body }) => body)).toEqual([
      { nickname: "Lucaço", position: "goalkeeper" },
      { nickname: "Lucaço" },
    ])
  })

  test("reads the access again when the API says the role is gone", async () => {
    const { queryClient } = openList("admin", everyone, {
      [PATCH]: () => refusal(403, "forbidden", "Você não tem permissão para isso."),
    })
    await openPlayer(/^Lucão/)
    type("Apelido", "Lucaço")
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toBe("Você não tem permissão para isso.")
    expect(queryClient.getQueryState(["access"])?.isInvalidated).toBe(true)
  })
})

describe("leaving the lists", () => {
  const DEACTIVATE = `POST ${PLAYERS_PATH}/${lucao.id}/deactivate`
  const DELETE = `DELETE ${PLAYERS_PATH}/${lucao.id}`
  const confirm = () => within(screen.getByRole("alertdialog"))

  async function startDeleting() {
    await openPlayer(/^Lucão/)
    click("Excluir")
    await screen.findByRole("alertdialog", { name: "Excluir Lucão?" })
    fireEvent.click(confirm().getByRole("button", { name: "Excluir" }))
  }

  test("deactivates after a confirmation", async () => {
    const { api } = openList("admin", everyone, { [DEACTIVATE]: () => Response.json({ ...lucao, status: "inactive" }) })
    await openPlayer(/^Lucão/)

    click("Inativar")
    await screen.findByRole("alertdialog", { name: "Inativar Lucão?" })
    expect(confirm().getByText("A pessoa sai das listas e o histórico fica.")).toBeDefined()
    expect(api.writes()).toEqual([])
    fireEvent.click(confirm().getByRole("button", { name: "Inativar" }))

    expect(await screen.findByText("Cadastro de Lucão inativado.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    expect(api.writes().map(({ route }) => route)).toEqual([DEACTIVATE])
  })

  test("reactivates who is inactive", async () => {
    const REACTIVATE = `POST ${PLAYERS_PATH}/${caio.id}/reactivate`
    const { api } = openList("admin", everyone, { [REACTIVATE]: () => Response.json({ ...caio, status: "active" }) })
    fireEvent.click(await screen.findByRole("button", { name: "Inativos 1" }))
    const sheet = await openPlayer(/^Caio/)
    expect(sheet.queryByRole("button", { name: "Inativar" })).toBeNull()

    click("Reativar")

    expect(await screen.findByText("Cadastro de Caio Lemos reativado.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([REACTIVATE])
  })

  test("deletes after a confirmation", async () => {
    openList("admin", everyone, { [DELETE]: () => new Response(null, { status: 204 }) })

    await startDeleting()

    expect(await screen.findByText("Cadastro de Lucão excluído.")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  test.each([
    ["deactivating", "Inativar", DEACTIVATE, () => Response.json({ ...lucao, status: "inactive" })],
    ["deleting", "Excluir", DELETE, () => new Response(null, { status: 204 })],
  ] as const)("keeps the keyboard at the list after %s", async (_, action, route, answer) => {
    let answerSlowly = false
    openList("admin", [lucao, rodrigo], {
      [LIST]: async () => {
        if (!answerSlowly) return Response.json({ players: [lucao, rodrigo] })
        await new Promise((resolve) => setTimeout(resolve, 200))
        return Response.json({ players: [rodrigo] })
      },
      [route]: () => {
        answerSlowly = true
        return answer()
      },
    })
    const row = await screen.findByRole("button", { name: /^Lucão/ })
    row.focus()
    await openPlayer(/^Lucão/)
    click(action)
    await screen.findByRole("alertdialog")
    fireEvent.click(confirm().getByRole("button", { name: action }))

    const list = screen.getByLabelText("Lista de jogadores")
    await waitFor(() => expect(document.activeElement).toBe(list))
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Lucão/ })).toBeNull())
    expect(document.activeElement).toBe(list)
  })

  test("gives the keyboard back to the row when the sheet is only closed", async () => {
    openList("admin")
    const row = await screen.findByRole("button", { name: /^Lucão/ })
    row.focus()
    const sheet = await openPlayer(/^Lucão/)

    fireEvent.click(sheet.getByRole("button", { name: "Fechar" }))

    await waitFor(() => expect(document.activeElement).toBe(row))
  })

  test("CA3: with history, offers to deactivate instead", async () => {
    const { api } = openList("admin", everyone, {
      [DELETE]: () => refusal(409, "player_has_history", "Este jogador tem jogos no histórico. Dá para inativar."),
      [DEACTIVATE]: () => Response.json({ ...lucao, status: "inactive" }),
    })

    await startDeleting()

    await screen.findByRole("alertdialog", { name: "Lucão tem jogos no histórico" })
    expect(confirm().getByText("Dá para inativar: a pessoa sai das listas e o histórico fica.")).toBeDefined()
    expect(confirm().getAllByRole("button").map((button) => button.textContent)).toEqual(["Cancelar", "Inativar"])
    fireEvent.click(confirm().getByRole("button", { name: "Inativar" }))

    expect(await screen.findByText("Cadastro de Lucão inativado.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([DELETE, DEACTIVATE])
  })

  test("CA3: with history and already inactive, has nothing else to offer", async () => {
    openList("admin", [{ ...lucao, status: "inactive" }], {
      [DELETE]: () => refusal(409, "player_has_history", "Este jogador tem jogos no histórico. Dá para inativar."),
    })
    fireEvent.click(await screen.findByRole("button", { name: "Inativos 1" }))

    await startDeleting()

    await screen.findByRole("alertdialog", { name: "Lucão tem jogos no histórico" })
    expect(confirm().getByText("Não dá para excluir. O cadastro já está inativo e o histórico fica.")).toBeDefined()
    expect(confirm().getAllByRole("button").map((button) => button.textContent)).toEqual(["Fechar"])
  })

  test("with a request to enter as this player, says to answer it first", async () => {
    const message = "Tem um pedido de entrada para este jogador."
    openList("admin", everyone, { [DELETE]: () => refusal(409, "player_requested", message) })

    await startDeleting()

    expect((await confirm().findByRole("alert")).textContent).toBe(message)
  })

  test("says why it failed inside the confirmation", async () => {
    openList("admin", everyone, { [DELETE]: () => Promise.reject(new TypeError("Failed to fetch")) })

    await startDeleting()

    expect((await confirm().findByRole("alert")).textContent).toBe(OFFLINE)
  })
})

describe("when somebody else signed in on another tab", () => {
  const confirmWith = (action: string) => async () => {
    await openPlayer(/^Lucão/)
    click(action)
    const question = within(await screen.findByRole("alertdialog", { name: `${action} Lucão?` }))
    fireEvent.click(question.getByRole("button", { name: action }))
  }

  test.each([
    [
      "creates",
      async () => {
        await openNewPlayer()
        type("Nome", "Dudu")
        click("Adicionar")
      },
      "O cadastro não foi salvo.",
    ],
    [
      "edits",
      async () => {
        await openPlayer(/^Lucão/)
        type("Apelido", "Lucaço")
        click("Salvar")
      },
      "O cadastro não foi salvo.",
    ],
    [
      "rates",
      async () => {
        await openPlayer(/^Lucão/)
        click("Salvar atributos")
      },
      "Os atributos não foram salvos.",
    ],
    ["deactivates", confirmWith("Inativar"), "O cadastro não foi inativado."],
    ["deletes", confirmWith("Excluir"), "O cadastro não foi excluído."],
    [
      "reactivates",
      async () => {
        fireEvent.click(await screen.findByRole("button", { name: "Inativos 1" }))
        await openPlayer(/^Caio/)
        click("Reativar")
      },
      "O cadastro não foi reativado.",
    ],
  ])("%s nobody", async (_, write, unsaved) => {
    const { api, queryClient } = openList("admin")
    await screen.findByText("Marcão")
    await signInOnAnotherTab({ queryClient, ...api, ...auth })
    await write()

    await expectChangeNotice(unsaved)
    expect(api.writes()).toEqual([])
    expect(screen.queryByRole("alert")).toBeNull()
  })
})

describe("between saving the player and the photo", () => {
  const dudu = playerOf({ name: "Dudu" })
  const CREATE = `POST ${PLAYERS_PATH}`
  const PATCH = `PATCH ${PLAYERS_PATH}/${lucao.id}`
  const PHOTO_FAILED = "Dudu está no grupo, mas a foto não subiu."
  const choosePhoto = (sheet: ReturnType<typeof within>) =>
    fireEvent.change(sheet.getByLabelText(/^Foto/), { target: { files: [new File(["x"], "x.jpg", { type: "image/jpeg" })] } })

  async function createThen(session: unknown) {
    const { api } = openList("admin", everyone, {
      [CREATE]: () => {
        auth.getSession.mockResolvedValue(session)
        return Response.json(dudu, { status: 201 })
      },
    })
    const sheet = await openNewPlayer()
    type("Nome", "Dudu")
    choosePhoto(sheet)
    click("Adicionar")
    return api
  }

  test("somebody else that signs in after the player is created sends no photo", async () => {
    const api = await createThen(OTHER_SESSION)

    await expectChangeNotice("A foto não foi salva.")
    expect(api.writes().map(({ route }) => route)).toEqual([CREATE])
    expect(screen.queryByText(/não subiu/)).toBeNull()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("the next try sends only the photo when the screen stays, without a connection to read who signed in", async () => {
    const PHOTO = `PUT ${PLAYERS_PATH}/${dudu.id}/photo`
    const { api, queryClient } = openList("admin", everyone, {
      [CREATE]: () => {
        auth.getSession.mockResolvedValue(OTHER_SESSION)
        return Response.json(dudu, { status: 201 })
      },
      "GET /groups": () => Promise.reject(new TypeError("Failed to fetch")),
      [PHOTO]: () => Response.json({ avatarUrl: "https://cdn.test/dudu.webp" }),
    })
    queryClient.setQueryDefaults(ACCESS_QUERY_KEY, { retryDelay: 0 })
    const sheet = await openNewPlayer()
    type("Nome", "Dudu")
    choosePhoto(sheet)
    const listReads = () => api.reads().filter(({ route }) => route === LIST).length
    const readsBefore = listReads()
    click("Adicionar")
    await expectChangeNotice("A foto não foi salva.")
    expect(await screen.findByRole("button", { name: /^Dudu/, hidden: true })).toBeDefined()

    click("Salvar")
    await act(settle)
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-busy")).toBeNull())
    await expectChangeNotice("A foto não foi salva.")
    expect(listReads()).toBe(readsBefore)

    auth.getSession.mockResolvedValue({ data: SESSION, error: null })
    click("Salvar")

    expect(await screen.findByText("Cadastro de Dudu atualizado.")).toBeDefined()
    expect(api.writes().map(({ route }) => route)).toEqual([CREATE, PHOTO])
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
  })

  /** The photo is not sent, and the screen stays because who signed in cannot be read. */
  async function createWithoutConnection(list: () => Response | Promise<Response>) {
    const { api, queryClient } = openList("admin", everyone, {
      [LIST]: list,
      [CREATE]: () => {
        auth.getSession.mockResolvedValue(OTHER_SESSION)
        return Response.json(dudu, { status: 201 })
      },
      "GET /groups": () => Promise.reject(new TypeError("Failed to fetch")),
    })
    queryClient.setQueryDefaults(ACCESS_QUERY_KEY, { retryDelay: 0 })
    queryClient.setQueryData(playerAttributesQuery(SLUG).queryKey, { players: everyone })
    fireEvent.click(await screen.findByRole("button", { name: "Novo jogador" }))
    const sheet = within(await screen.findByRole("dialog", { name: "Novo jogador" }))
    type("Nome", "Dudu")
    choosePhoto(sheet)
    click("Adicionar")
    await expectChangeNotice("A foto não foi salva.")
    return { api, queryClient }
  }

  test("the first read of the list goes on when the player is created before it ends", async () => {
    let answer: (response: Response) => void = () => {}
    const reading = new Promise<Response>((resolve) => (answer = resolve))
    await createWithoutConnection(() => reading)

    answer(Response.json({ players: [...everyone, dudu] }))

    expect(await screen.findByRole("button", { name: /^Dudu/, hidden: true })).toBeDefined()
  })

  test("the list to rate is only read again when its screen opens", async () => {
    const { api, queryClient } = await createWithoutConnection(() => Response.json({ players: everyone }))

    expect(queryClient.getQueryState(playerAttributesQuery(SLUG).queryKey)?.isInvalidated).toBe(true)
    expect(api.reads().map(({ route }) => route)).not.toContain(`GET ${PLAYERS_PATH}/attributes`)
  })

  test("a player created late does not get in the list of who signed in meanwhile", async () => {
    let answer: (response: Response) => void = () => {}
    const creating = new Promise<Response>((resolve) => (answer = resolve))
    const { api, queryClient } = openList("admin", everyone, { [CREATE]: () => creating })
    const sheet = await openNewPlayer()
    type("Nome", "Dudu")
    choosePhoto(sheet)
    await signInOnAnotherTab({ queryClient, ...api, ...auth })
    auth.getSession.mockResolvedValueOnce({ data: SESSION, error: null })
    click("Adicionar")
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    await comeBackToTab(queryClient)
    await screen.findByRole("button", { name: /^Lucão/ })

    answer(Response.json(dudu, { status: 201 }))
    await act(settle)

    expect(screen.getByRole("button", { name: /^Lucão/ })).toBeDefined()
    expect(screen.queryByRole("button", { name: /^Dudu/ })).toBeNull()
    expect(api.writes().map(({ route }) => route)).toEqual([CREATE])
  })

  test("somebody else that signs in after the player is changed sends no photo", async () => {
    const { api } = openList("admin", everyone, {
      [PATCH]: () => {
        auth.getSession.mockResolvedValue(OTHER_SESSION)
        return Response.json({ ...lucao, nickname: "Lucaço" })
      },
    })
    const sheet = await openPlayer(/^Lucão/)
    type("Apelido", "Lucaço")
    choosePhoto(sheet)
    click("Salvar")

    await expectChangeNotice("A foto não foi salva.")
    expect(api.writes().map(({ route }) => route)).toEqual([PATCH])
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("a session that is over is still a photo that did not go up", async () => {
    const api = await createThen({ data: null, error: null })

    expect(await screen.findByText(PHOTO_FAILED)).toBeDefined()
    expect(screen.queryByText(/Outra conta/)).toBeNull()
    expect(api.writes().map(({ route }) => route)).toEqual([CREATE])
  })
})

describe("a removed player", () => {
  const REMOVED = "Não dá mais para alterar este jogador: a conta foi excluída."
  const removed = playerOf({ name: "Jogador removido", status: "inactive", isRemoved: true })

  test("CA9: shows up among the inactive ones, with nothing to open", async () => {
    openList("owner", [caio, lucao, removed])
    fireEvent.click(await screen.findByRole("button", { name: "Inativos 2" }))

    expect(screen.getByText("Jogador removido")).toBeDefined()
    expect(screen.queryByRole("button", { name: /Jogador removido/ })).toBeNull()
    expect(screen.getByRole("button", { name: /^Caio Lemos/ })).toBeDefined()
  })

  test.each([
    ["saving", "Salvar", `PATCH ${PLAYERS_PATH}/${caio.id}`],
    ["reactivating", "Reativar", `POST ${PLAYERS_PATH}/${caio.id}/reactivate`],
  ])("CA9: closes the sheet and says why when the player was removed in the meantime: %s", async (_, action, route) => {
    const players = [caio]
    openList("owner", players, {
      [route]: () => {
        players[0] = { ...removed, id: caio.id }
        return refusal(409, "player_removed", REMOVED)
      },
    })
    fireEvent.click(await screen.findByRole("button", { name: "Inativos 1" }))
    await openPlayer(/^Caio/)
    type("Apelido", "Caião")

    click(action)

    expect(await screen.findByText(REMOVED)).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull())
    await waitFor(() => expect(screen.queryByRole("button", { name: /^Caio/ })).toBeNull())
    expect(document.activeElement).toBe(screen.getByLabelText("Lista de jogadores"))
  })
})
