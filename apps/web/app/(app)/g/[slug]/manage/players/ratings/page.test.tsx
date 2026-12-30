import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import {
  ratePlayersRequestSchema,
  type GroupRole,
  type PlayerWithAttributes,
  type RatePlayersRequest,
} from "@meujogo/shared"
import { useSyncExternalStore } from "react"
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { ACCESS_QUERY_KEY } from "../../../../../../../lib/query-client"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { answerLeaving, closeTab, isAskingToLeave } from "../../../../../../../features/navigation/test-support"
import { announceTraversals } from "../../../../../../../features/navigation/traversal"
import { PLAYERS_PATH, playerOf, refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { comeBackToTab, OTHER_SESSION, settle } from "../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "players", "ratings"],
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(onAddressChange, () => window.location.search)),
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: session }))

const PATH = `/g/${SLUG}/manage/players/ratings`
const LIST = `GET ${PLAYERS_PATH}/attributes`
const SAVE = `PUT ${PLAYERS_PATH}/attributes`
const NOW = "2026-12-27T12:00:00.000Z"
const MEDIUM = { skill: "medium", fieldPosition: "midfield", pace: "medium" } as const

const dudu = playerOf({ name: "Dudu" })
const lucao = playerOf({ name: "Lucas Andrade", nickname: "Lucão" })
const bia = playerOf({ name: "Bia", skill: "high", attributesRatedAt: "2026-12-01T12:00:00.000Z" })
const everyone = [dudu, lucao, bia]

/** Next tells `useSearchParams` about `replaceState`; here it is the stub of the history that does. */
const addressListeners = new Set<() => void>()
function onAddressChange(listener: () => void) {
  addressListeners.add(listener)
  return () => addressListeners.delete(listener)
}

beforeEach(() => {
  navigation.slug = SLUG
  stillSignedIn()
  window.history.replaceState(null, "", PATH)
  const replaceState = window.history.replaceState.bind(window.history)
  vi.spyOn(window.history, "replaceState").mockImplementation((...change) => {
    replaceState(...change)
    addressListeners.forEach((listener) => listener())
  })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

/** The API with a list that a save changes, in the order of the API: unrated first, then by name. */
function openRatings({
  role = "owner",
  players = everyone,
  handlers = {},
}: { role?: GroupRole; players?: PlayerWithAttributes[]; handlers?: Parameters<typeof stubApi>[0] } = {}) {
  const server = { players }
  const api = stubApi({
    [LIST]: () => Response.json({ players: server.players }),
    [SAVE]: ({ body }) => {
      const { ratings } = ratePlayersRequestSchema.parse(body)
      const saved = ratings.map(({ playerId, ...attributes }) => {
        const player = server.players.find(({ id }) => id === playerId)
        if (!player) throw new Error("Unknown player")
        return { ...player, ...attributes, attributesRatedAt: NOW }
      })
      const byName = server.players
        .map((player) => saved.find(({ id }) => id === player.id) ?? player)
        .toSorted((one, other) => (one.nickname ?? one.name).localeCompare(other.nickname ?? other.name, "pt-BR"))
      server.players = [
        ...byName.filter(({ attributesRatedAt }) => !attributesRatedAt),
        ...byName.filter(({ attributesRatedAt }) => attributesRatedAt),
      ]
      return Response.json({ players: saved })
    },
    ...handlers,
  })
  const queryClient = renderInGroup(<Page />, role)
  return { api, server, queryClient }
}

const row = (name: string) => within(screen.getByText(name).closest("li") as HTMLElement)
// By text, because twenty players make too many buttons to look for by role.
const tap = (name: string, level: string) => fireEvent.click(row(name).getByText(level, { selector: "button" }))
const pressed = (name: string) =>
  row(name)
    .getAllByRole("button", { pressed: true })
    .map((level) => level.textContent)
const names = () =>
  screen.queryAllByRole("group", { name: /^Atributos de / }).map((group) => group.getAttribute("aria-label")?.slice(13))
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }))
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Salvar" })
const search = (text: string) => fireEvent.change(screen.getByRole("searchbox", { name: "Buscar jogador" }), { target: { value: text } })
const sent = (api: ReturnType<typeof stubApi>) => api.writes().map(({ body }) => (body as RatePlayersRequest).ratings)
const loaded = () => screen.findByText("Dudu")
const refresh = (queryClient: ReturnType<typeof renderInGroup>) =>
  act(() => queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "players"] }))

describe("the list", () => {
  test("shows everyone in the order of the API, with the levels and who is not rated", async () => {
    openRatings()
    await loaded()

    expect(names()).toEqual(["Dudu", "Lucão", "Bia"])
    expect(screen.getByRole("banner").textContent).toBe("Atributos de jogo2 sem avaliação")
    expect(row("Dudu").getByText("Sem avaliação")).toBeDefined()
    expect(row("Bia").queryByText("Sem avaliação")).toBeNull()
    expect(pressed("Bia")).toEqual(["Alta", "Meio", "Normal"])
    expect(row("Lucão").getByRole("group", { name: "Posição em campo, Lucão" })).toBeDefined()
    expect(screen.getByText("Só você e os admins veem isso. Vale para os próximos sorteios.")).toBeDefined()
  })

  test("filters who is not rated, with the count, and writes it in the address", async () => {
    openRatings()
    await loaded()
    const pills = within(screen.getByRole("group", { name: "Filtrar jogadores" })).getAllByRole("button")
    expect(pills.map((pill) => pill.textContent)).toEqual(["Todos", "Sem avaliação 2"])

    click("Sem avaliação 2")
    expect(names()).toEqual(["Dudu", "Lucão"])
    expect(window.location.search).toBe("?filter=unrated")

    click("Todos")
    expect(names()).toHaveLength(3)
    expect(window.location.search).toBe("?filter=all")
  })

  test.each([
    ["unrated", 2],
    ["all", 3],
    ["last-session", 3],
    ["qualquer", 3],
  ])("opens with the filter %s of the address", async (filter, count) => {
    window.history.replaceState(null, "", `${PATH}?filter=${filter}`)
    openRatings()
    await loaded()

    expect(names()).toHaveLength(count)
  })

  test("searches by name or nickname, without accents", async () => {
    openRatings()
    await loaded()

    search("lucao")
    expect(names()).toEqual(["Lucão"])
    search("zico")
    expect(screen.getByText("Ninguém com esse nome.")).toBeDefined()
  })

  test("says that everyone is rated when the filter is empty", async () => {
    window.history.replaceState(null, "", `${PATH}?filter=unrated`)
    openRatings({ players: [bia] })

    expect(await screen.findByText("Todo mundo já foi avaliado.")).toBeDefined()
    expect(screen.getByRole("banner").textContent).toBe("Atributos de jogo")
  })

  test("says there is nobody to rate", async () => {
    openRatings({ players: [] })

    expect(await screen.findByText("Ninguém para avaliar ainda.")).toBeDefined()
    expect(screen.getByText("Quem joga na linha aparece aqui depois do cadastro.")).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver jogadores" }).getAttribute("href")).toBe(`/g/${SLUG}/manage/players`)
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
  })

  test("shows that it is loading", () => {
    openRatings({ handlers: { [LIST]: () => new Promise(() => {}) } })

    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
  })

  test("shows the failure and loads again on request", async () => {
    const { api } = openRatings({ handlers: { [LIST]: () => refusal(400, "bad_request", "Pedido inválido.") } })
    expect((await screen.findByRole("alert")).textContent).toContain("Sem conexão. Tenta de novo em instantes.")

    api.handlers[LIST] = () => Response.json({ players: everyone })
    click("Tentar de novo")

    expect(await loaded()).toBeDefined()
  })

  test("goes back to the players when it was opened by the address", async () => {
    openRatings()
    await loaded()

    click("Voltar")

    expect(navigation.replace).toHaveBeenCalledWith(`/g/${SLUG}/manage/players`)
  })
})

describe("who can rate", () => {
  test.each(["moderator", "player"] as const)("the %s sees that it is not allowed, and nothing is asked to the API", (role) => {
    const { api } = openRatings({ role })

    expect(screen.getByText("Só quem é admin avalia os atributos.")).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver jogadores" })).toBeDefined()
    expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
    expect(api.reads()).toEqual([])
  })

  test("the admin rates", async () => {
    openRatings({ role: "admin" })

    expect(await loaded()).toBeDefined()
  })

  test("someone who lost the role before the list came sees that it is not allowed", async () => {
    openRatings({
      handlers: {
        [LIST]: () => refusal(403, "forbidden", "Você não tem permissão."),
        "GET /groups": () => Response.json({ groups: groupsAs("player") }),
      },
    })

    expect(await screen.findByText("Só quem é admin avalia os atributos.")).toBeDefined()
  })
})

describe("saving", () => {
  test("sends only who was touched, the one confirmed as medium included, and reorders the list", async () => {
    window.history.replaceState(null, "", `${PATH}?filter=unrated`)
    const { api } = openRatings({ players: [dudu, playerOf({ name: "Igor" }), lucao, bia] })
    await loaded()

    tap("Dudu", "Média")
    tap("Lucão", "Alta")
    tap("Lucão", "Rápido")
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
    expect(pressed("Dudu")).toEqual(["Média", "Meio", "Normal"])
    expect(row("Igor").getByText("Sem avaliação")).toBeDefined()
    expect(screen.getByText(/para salvar$/).textContent).toBe("2 jogadores para salvar")
    fireEvent.click(saveButton())

    expect(await screen.findByText("2 jogadores avaliados.")).toBeDefined()
    expect(sent(api)).toEqual([
      [
        { playerId: dudu.id, ...MEDIUM },
        { playerId: lucao.id, ...MEDIUM, skill: "high", pace: "fast" },
      ],
    ])
    await waitFor(() => expect(names()).toEqual(["Igor"]))
    click("Todos")
    expect(names()).toEqual(["Igor", "Bia", "Dudu", "Lucão"])
    expect(screen.queryByText("Falta salvar")).toBeNull()
    expect(pressed("Lucão")).toEqual(["Alta", "Meio", "Rápido"])
  })

  test("rates twenty players in one screen and one save, with up to three taps each", async () => {
    const players = Array.from({ length: 20 }, (_, index) => playerOf({ name: `Jogador ${String(index + 10)}` }))
    const { api } = openRatings({ players })
    await screen.findByText("Jogador 10")

    // One tap per player at each attribute, found and drawn together to keep the test light.
    for (const level of ["Alta", "Recuado", "Lento"]) {
      const taps = screen.getAllByText(level, { selector: "button" })
      expect(taps).toHaveLength(20)
      act(() => taps.forEach((button) => button.click()))
    }
    fireEvent.click(saveButton())

    expect(await screen.findByText("20 jogadores avaliados.")).toBeDefined()
    expect(sent(api)).toEqual([
      players.map(({ id }) => ({ playerId: id, skill: "high", fieldPosition: "defense", pace: "slow" })),
    ])
  })

  test("tells how many of the marked ones are out of sight, by the filter or the search", async () => {
    openRatings()
    await loaded()
    const summary = () => screen.getByText(/para salvar/).textContent
    tap("Bia", "Média")
    tap("Dudu", "Alta")
    tap("Lucão", "Alta")
    expect(summary()).toBe("3 jogadores para salvar")

    click("Sem avaliação 2")
    expect(summary()).toBe("3 jogadores para salvar, 1 não aparece agora")
    search("dudu")
    expect(summary()).toBe("3 jogadores para salvar, 2 não aparecem agora")

    click("Todos")
    search("")
    expect(summary()).toBe("3 jogadores para salvar")
  })

  test("asks for a touch instead of sending nothing", async () => {
    const { api } = openRatings()
    await loaded()

    fireEvent.click(saveButton())

    expect(screen.getByRole("alert").textContent).toBe("Toque no nível de pelo menos um jogador para salvar.")
    expect(api.writes()).toEqual([])
    tap("Dudu", "Alta")
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("sends one request for two taps at the same moment, and locks the levels meanwhile", async () => {
    let answer: (response: Response) => void = () => {}
    const { api } = openRatings({
      handlers: { [SAVE]: () => new Promise<Response>((resolve) => (answer = resolve)) },
    })
    await loaded()
    tap("Dudu", "Alta")

    act(() => {
      saveButton().click()
      saveButton().click()
    })

    await waitFor(() => expect(saveButton().getAttribute("aria-busy")).toBe("true"))
    expect(api.writes()).toHaveLength(1)
    expect(row("Dudu").getByRole<HTMLButtonElement>("button", { name: "Alta" }).disabled).toBe(true)
    expect(row("Bia").getByRole<HTMLButtonElement>("button", { name: "Alta" }).disabled).toBe(true)
    await act(async () => answer(Response.json({ players: [{ ...dudu, skill: "high", attributesRatedAt: NOW }] })))
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
  })

  test("keeps the touches through the filter, the search and a new list, in the same order", async () => {
    const { api, server, queryClient } = openRatings()
    await loaded()
    tap("Lucão", "Alta")

    click("Sem avaliação 2")
    search("dudu")
    search("")
    const zeca = playerOf({ name: "Zeca", attributesRatedAt: NOW })
    server.players = [
      playerOf({ name: "Abel" }),
      { ...bia, attributesRatedAt: null, skill: "low" },
      { ...dudu, attributesRatedAt: NOW, pace: "fast" },
      { ...lucao, attributesRatedAt: NOW, skill: "low", pace: "slow" },
      zeca,
    ]
    await refresh(queryClient)

    await waitFor(() => expect(names()).toEqual(["Lucão", "Bia", "Abel"]))
    expect(pressed("Lucão")).toEqual(["Alta", "Meio", "Normal"])
    click("Todos")
    expect(names()).toEqual(["Dudu", "Lucão", "Bia", "Abel", "Zeca"])
    expect(pressed("Dudu")).toEqual(["Média", "Meio", "Rápido"])

    search("bia")
    fireEvent.click(saveButton())
    await waitFor(() => expect(sent(api)).toEqual([[{ playerId: lucao.id, ...MEDIUM, skill: "high" }]]))
  })

  test.each([
    ["the connection fails", () => Promise.reject(new TypeError("Failed to fetch")), "Sem conexão. Tenta de novo em instantes."],
    ["the API fails", () => refusal(500, "internal_error", "Algo deu errado do nosso lado."), "Algo deu errado do nosso lado."],
  ])("keeps everything when %s, and saves on the next try", async (_, fail, text) => {
    const { api } = openRatings()
    await loaded()
    const works = api.handlers[SAVE]
    api.handlers[SAVE] = fail
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())

    expect((await screen.findByRole("alert")).textContent).toBe(text)
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
    expect(pressed("Dudu")).toEqual(["Alta", "Meio", "Normal"])

    if (works) api.handlers[SAVE] = works
    fireEvent.click(saveButton())
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("when a player is gone, loads the list again, leaves the player out and asks to save again", async () => {
    const { api, server } = openRatings()
    await loaded()
    const works = api.handlers[SAVE]
    api.handlers[SAVE] = () => {
      server.players = [lucao, bia]
      return refusal(404, "not_found", "Não encontramos o que você procurou.")
    }
    tap("Dudu", "Alta")
    tap("Lucão", "Alta")
    fireEvent.click(saveButton())

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Dudu saiu da lista, e essa avaliação não vai ser salva. Salve de novo para gravar os outros."
    )
    expect(names()).toEqual(["Lucão", "Bia"])
    expect(screen.getByText(/para salvar$/).textContent).toBe("1 jogador para salvar")

    if (works) api.handlers[SAVE] = works
    fireEvent.click(saveButton())
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
    expect(sent(api)[1]).toEqual([{ playerId: lucao.id, ...MEDIUM, skill: "high" }])
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("offers to save the others when somebody was removed", async () => {
    const { api, server } = openRatings()
    await loaded()
    api.handlers[SAVE] = () => {
      server.players = [lucao, bia]
      return refusal(409, "player_removed", "Não dá mais para alterar este jogador: a conta foi excluída.")
    }
    tap("Dudu", "Alta")
    tap("Lucão", "Alta")
    fireEvent.click(saveButton())

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Dudu saiu da lista, e essa avaliação não vai ser salva. Salve de novo para gravar os outros."
    )
  })

  test("says so when a player is gone and the list could not be read again", async () => {
    const { api } = openRatings({ handlers: { [SAVE]: () => refusal(404, "not_found", "Não encontramos.") } })
    await loaded()
    api.handlers[LIST] = () => refusal(400, "bad_request", "Pedido inválido.")
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Alguém que você marcou não está mais no grupo, e a lista não atualizou. Tenta salvar de novo."
    )
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
  })

  test("warns about a touched player that left the list before the save", async () => {
    const { server, queryClient } = openRatings()
    await loaded()
    tap("Dudu", "Alta")
    tap("Lucão", "Alta")
    server.players = [bia]
    await refresh(queryClient)

    expect((await screen.findByRole("alert")).textContent).toBe("Dudu e Lucão saíram da lista, e essas avaliações não vão ser salvas.")
  })

  describe("when the role is lost", () => {
    const REFUSED = "Só quem é admin avalia os atributos."
    const NOT_SAVED = "O que você marcou não foi salvo."
    const expectNoAttributes = (queryClient: ReturnType<typeof renderInGroup>) => {
      expect(names()).toEqual([])
      const cached = JSON.stringify(queryClient.getQueriesData({ queryKey: ["groups", SLUG, "players"] }))
      expect(cached).not.toMatch(/skill|fieldPosition|pace|attributesRatedAt/)
    }

    test("by a save refused, takes every attribute away, the marked ones and the cache included", async () => {
      const { api, queryClient } = openRatings({
        handlers: {
          [SAVE]: () => refusal(403, "forbidden", "Você não tem permissão para fazer isso."),
          // Even if the access takes long to tell the new role.
          "GET /groups": () => new Promise(() => {}),
        },
      })
      await loaded()
      queryClient.setQueryData(["groups", SLUG, "players", "with-attributes"], { players: everyone })
      tap("Dudu", "Alta")
      fireEvent.click(saveButton())

      expect(await screen.findByText(REFUSED)).toBeDefined()
      expect(screen.getByText(NOT_SAVED)).toBeDefined()
      expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
      expectNoAttributes(queryClient)
      expect(api.reads().filter(({ route }) => route === LIST)).toHaveLength(1)
    })

    test("by a list refused behind the screen", async () => {
      const { api, queryClient } = openRatings({ handlers: { "GET /groups": () => new Promise(() => {}) } })
      await loaded()
      tap("Dudu", "Alta")
      api.handlers[LIST] = () => refusal(403, "forbidden", "Você não tem permissão para fazer isso.")
      await refresh(queryClient)

      expect(await screen.findByText(NOT_SAVED)).toBeDefined()
      expectNoAttributes(queryClient)
    })

    test("by the access, and does not bring the marks back with the role", async () => {
      const { queryClient } = openRatings()
      await loaded()
      tap("Dudu", "Alta")
      const signedIn = queryClient.getQueryData<object>(ACCESS_QUERY_KEY)

      act(() => void queryClient.setQueryData(ACCESS_QUERY_KEY, { ...signedIn, groups: groupsAs("moderator") }))
      expect(await screen.findByText(NOT_SAVED)).toBeDefined()
      expectNoAttributes(queryClient)

      act(() => void queryClient.setQueryData(ACCESS_QUERY_KEY, { ...signedIn, groups: groupsAs("admin") }))
      await loaded()
      expect(screen.queryByText("Falta salvar")).toBeNull()
    })

    test("says nothing about marks when there were none", async () => {
      const { api, queryClient } = openRatings({ handlers: { "GET /groups": () => new Promise(() => {}) } })
      await loaded()
      api.handlers[LIST] = () => refusal(403, "forbidden", "Você não tem permissão para fazer isso.")
      await refresh(queryClient)

      expect(await screen.findByText(REFUSED)).toBeDefined()
      expect(screen.queryByText(NOT_SAVED)).toBeNull()
    })
  })

  test("offers the sign-in in another tab when the session is over, without leaving the screen", async () => {
    const { api, queryClient } = openRatings({
      handlers: { [SAVE]: () => refusal(401, "unauthenticated", "Entre para continuar.") },
    })
    await loaded()
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())

    expect((await screen.findByRole("alert")).textContent).toContain("Sua sessão acabou.")
    expect(screen.getByRole("link", { name: "Entrar em outra aba" }).getAttribute("target")).toBe("_blank")
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
    expect(api.reads()).toHaveLength(1)
    expect(queryClient.getQueryState(ACCESS_QUERY_KEY)?.isInvalidated).toBe(false)
  })
})

describe("leaving", () => {
  const PARENT = `/g/${SLUG}/manage/players`

  beforeAll(announceTraversals)

  test("asks on the back button, and staying keeps the marks", async () => {
    openRatings()
    await loaded()
    tap("Dudu", "Alta")

    click("Voltar")
    await answerLeaving("Continuar editando")
    expect(pressed("Dudu")).toEqual(["Alta", "Meio", "Normal"])
    expect(screen.getByText("para salvar", { exact: false })).toBeDefined()
    expect(navigation.replace).not.toHaveBeenCalled()

    click("Voltar")
    await answerLeaving("Sair")
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PARENT)
  })

  test("asks on the back of the browser, which goes on when the person agrees", async () => {
    window.history.pushState(null, "", "/before")
    window.history.pushState(null, "", PATH)
    openRatings()
    await loaded()
    tap("Dudu", "Alta")

    window.history.back()
    await waitFor(() => expect(isAskingToLeave()).toBe(true))
    await waitFor(() => expect(window.location.pathname).toBe(PATH))
    await answerLeaving("Continuar editando")
    expect(pressed("Dudu")).toEqual(["Alta", "Meio", "Normal"])

    window.history.back()
    await waitFor(() => expect(isAskingToLeave()).toBe(true))
    await waitFor(() => expect(window.location.pathname).toBe(PATH))
    await answerLeaving("Sair")
    await waitFor(() => expect(window.location.pathname).toBe("/before"))
  })

  test("asks nothing without marks", async () => {
    openRatings()
    await loaded()

    expect(closeTab()).toBe(false)
    click("Voltar")
    expect(isAskingToLeave()).toBe(false)
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PARENT)
  })

  test("the filter and the search ask nothing, and the marks they hide still count", async () => {
    openRatings()
    await loaded()
    tap("Bia", "Média")

    click(/^Sem avaliação/)
    search("Dudu")
    expect(names()).toEqual(["Dudu"])
    expect(isAskingToLeave()).toBe(false)

    expect(closeTab()).toBe(true)
    click("Voltar")
    await answerLeaving("Continuar editando")
  })

  test("asks nothing after saving, and asks again after another mark", async () => {
    openRatings()
    await loaded()
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())
    await screen.findByText("1 jogador avaliado.")

    expect(closeTab()).toBe(false)
    click("Voltar")
    expect(isAskingToLeave()).toBe(false)
    expect(navigation.replace).toHaveBeenCalledTimes(1)

    tap("Bia", "Média")
    expect(closeTab()).toBe(true)
    click("Voltar")
    await answerLeaving("Continuar editando")
    expect(navigation.replace).toHaveBeenCalledTimes(1)
  })

  test("asks while it is being saved, and still has the marks to lose when that fails", async () => {
    let answer: (response: Response) => void = () => {}
    const { api } = openRatings({ handlers: { [SAVE]: () => new Promise((resolve) => (answer = resolve)) } })
    await loaded()
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())
    await waitFor(() => expect(api.writes()).toHaveLength(1))

    expect(closeTab()).toBe(true)
    click("Voltar")
    expect(isAskingToLeave()).toBe(true)

    await act(async () => answer(refusal(503, "busy", "Muita coisa mudando agora.")))
    await screen.findByText("Muita coisa mudando agora.")
    expect(isAskingToLeave()).toBe(true)
    await answerLeaving("Continuar editando")
    expect(closeTab()).toBe(true)
  })

  test("has nothing to ask of who lost the role, not even with the question open", async () => {
    const { queryClient } = openRatings()
    await loaded()
    tap("Dudu", "Alta")
    click("Voltar")
    expect(isAskingToLeave()).toBe(true)

    act(() => {
      queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: groupsAs("player") }))
    })

    await waitFor(() => expect(isAskingToLeave()).toBe(false))
    expect(closeTab()).toBe(false)
    click("Voltar")
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PARENT)
  })

  test("a marked player that left the list is nothing to lose", async () => {
    const { server, queryClient } = openRatings()
    await loaded()
    tap("Dudu", "Alta")
    server.players = [lucao, bia]
    await refresh(queryClient)
    await waitFor(() => expect(names()).not.toContain("Dudu"))

    expect(closeTab()).toBe(false)
  })
})

describe("when the session is over", () => {
  const CHANGED = "Outra conta entrou neste navegador. O que estava marcado não foi salvo."
  const signedOut = () => refusal(401, "unauthenticated", "Entre para continuar.")

  test("does not read the list again until a save works, so that the screen stays up", async () => {
    const { api, queryClient } = openRatings()
    await loaded()
    const [save, list] = [api.handlers[SAVE], api.handlers[LIST]]
    api.handlers[SAVE] = signedOut
    api.handlers[LIST] = signedOut
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())
    await screen.findByRole("link", { name: "Entrar em outra aba" })

    await refresh(queryClient)
    expect(api.reads()).toHaveLength(1)
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()

    if (save && list) Object.assign(api.handlers, { [SAVE]: save, [LIST]: list })
    fireEvent.click(saveButton())
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
    await waitFor(() => expect(api.reads()).toHaveLength(2))
  })

  /** What the access gate does on the way to the sign-in and back. */
  async function leaveAndComeBack(queryClient: ReturnType<typeof renderInGroup>, access: object, back: object) {
    act(() => void queryClient.setQueryData(ACCESS_QUERY_KEY, access))
    await waitFor(() => expect(names()).toEqual([]))
    act(() => void queryClient.setQueryData(ACCESS_QUERY_KEY, back))
  }

  test("gives the marks back when the same account signs in again", async () => {
    const { api, queryClient } = openRatings()
    await loaded()
    const signedIn = queryClient.getQueryData<object>(ACCESS_QUERY_KEY) ?? {}
    tap("Dudu", "Alta")

    await leaveAndComeBack(queryClient, { status: "signed_out" }, signedIn)

    await loaded()
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
    fireEvent.click(saveButton())
    await waitFor(() => expect(sent(api)).toEqual([[{ playerId: dudu.id, ...MEDIUM, skill: "high" }]]))
  })

  test("gives them back when the group changed its address in the meantime", async () => {
    const MOVED = "racha-do-ze"
    const { api, queryClient } = openRatings()
    await loaded()
    const signedIn = queryClient.getQueryData<{ groups: object[] }>(ACCESS_QUERY_KEY)
    const [group, ...others] = signedIn?.groups ?? []
    tap("Dudu", "Alta")
    api.handlers[`GET /groups/${MOVED}/players/attributes`] = () => Response.json({ players: everyone })

    act(() => void queryClient.setQueryData(ACCESS_QUERY_KEY, { status: "signed_out" }))
    await waitFor(() => expect(names()).toEqual([]))
    navigation.slug = MOVED
    act(
      () =>
        void queryClient.setQueryData(ACCESS_QUERY_KEY, { ...signedIn, groups: [{ ...group, slug: MOVED }, ...others] })
    )

    await loaded()
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
  })

  test("does not give them to another account, nor to who only left the screen", async () => {
    const { queryClient } = openRatings()
    await loaded()
    const signedIn = queryClient.getQueryData<object>(ACCESS_QUERY_KEY) ?? {}
    tap("Dudu", "Alta")
    await leaveAndComeBack(
      queryClient,
      { status: "signed_out" },
      { ...signedIn, account: { name: "Marta", email: "marta@example.com", image: null } }
    )
    await loaded()
    expect(screen.queryByText("Falta salvar")).toBeNull()

    tap("Dudu", "Alta")
    await leaveAndComeBack(queryClient, { ...signedIn, groups: [] }, signedIn)
    await loaded()
    expect(screen.queryByText("Falta salvar")).toBeNull()
  })

  test.each([
    ["fails", () => session.getSession.mockResolvedValue({ data: null, error: { status: 500, message: "Algo." } })],
    ["is refused for too many calls", () => session.getSession.mockResolvedValue({ data: null, error: { status: 429 } })],
    ["has no connection", () => session.getSession.mockRejectedValue(new TypeError("Failed to fetch"))],
  ])("sends nothing when the check of the account %s, keeps the marks and saves on the next try", async (_, fail) => {
    const { api } = openRatings()
    await loaded()
    tap("Dudu", "Alta")
    fail()
    fireEvent.click(saveButton())

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
    expect(api.writes()).toEqual([])
    expect(api.reads()).toHaveLength(1)
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()

    stillSignedIn()
    fireEvent.click(saveButton())
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
    expect(sent(api)).toHaveLength(1)
  })

  // The cookie can be of another account even when the answer is empty, and the API would take the save.
  test.each([
    ["null", { data: null, error: null }],
    ["no body", { data: "", error: null }],
    ["a refusal", { data: null, error: { status: 401 } }],
  ])("sends nothing and asks to sign in when the check answers %s, and saves once it finds the account", async (_, answer) => {
    const { api } = openRatings()
    await loaded()
    tap("Dudu", "Alta")
    session.getSession.mockResolvedValue(answer)
    fireEvent.click(saveButton())

    expect(await screen.findByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(row("Dudu").getByText("Falta salvar")).toBeDefined()
    expect(api.writes()).toEqual([])
    expect(api.reads()).toHaveLength(1)

    stillSignedIn()
    fireEvent.click(saveButton())
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
    expect(sent(api)).toEqual([[{ playerId: dudu.id, ...MEDIUM, skill: "high" }]])
  })

  test("says nothing about marks when the account changes without any", async () => {
    const { queryClient } = openRatings()
    await loaded()
    const signedIn = queryClient.getQueryData<object>(ACCESS_QUERY_KEY)
    const marta = { name: "Marta", email: "marta@example.com", image: null }

    await act(async () => void queryClient.setQueryData(ACCESS_QUERY_KEY, { ...signedIn, account: marta }))

    expect(screen.queryByText(CHANGED)).toBeNull()
  })

  const asAdmin = { "GET /groups": () => Response.json({ groups: groupsAs("admin") }) }

  test("marks being saved when another account signs in are not said to be lost", async () => {
    let answer: (response: Response) => void = () => {}
    const saving = new Promise<Response>((resolve) => (answer = resolve))
    const { api, queryClient } = openRatings({ handlers: { ...asAdmin, [SAVE]: () => saving } })
    await loaded()
    tap("Dudu", "Alta")
    fireEvent.click(saveButton())
    await waitFor(() => expect(api.writes()).toHaveLength(1))
    session.getSession.mockResolvedValue(OTHER_SESSION)
    await comeBackToTab(queryClient)

    expect(await screen.findByText("Outra conta entrou neste navegador.")).toBeDefined()
    answer(Response.json({ players: everyone }))
    await act(settle)
    expect(screen.getAllByText(/Outra conta/)).toHaveLength(1)
    expect(screen.queryByText(/não foi salvo|avaliado\./)).toBeNull()
  })

  test("marks that nobody was saving are said to be lost when another account signs in", async () => {
    const { api, queryClient } = openRatings({ handlers: asAdmin })
    await loaded()
    tap("Dudu", "Alta")
    session.getSession.mockResolvedValue(OTHER_SESSION)
    await comeBackToTab(queryClient)

    expect(await screen.findAllByText(CHANGED)).toHaveLength(1)
    expect(api.writes()).toEqual([])
  })

  test("does not save as somebody else who signed in on another tab", async () => {
    const { api, queryClient } = openRatings({
      handlers: { "GET /groups": () => Response.json({ groups: groupsAs("admin") }) },
    })
    await loaded()
    tap("Dudu", "Alta")
    session.getSession.mockResolvedValue({
      data: { ...SESSION, user: { ...SESSION.user, id: "u2", name: "Marta", email: "marta@example.com" } },
      error: null,
    })
    fireEvent.click(saveButton())

    await waitFor(() =>
      expect(queryClient.getQueryData(ACCESS_QUERY_KEY)).toMatchObject({ account: { email: "marta@example.com" } })
    )
    await waitFor(() => expect(saveButton().getAttribute("aria-busy")).toBeNull())
    expect(api.writes()).toEqual([])
    expect(await screen.findAllByText(CHANGED)).toHaveLength(1)
  })
})

describe("what the other screens read", () => {
  test("gets the new values, and an answer from before the save does not bring the old ones back", async () => {
    const { api, queryClient } = openRatings()
    await loaded()
    const listKey = ["groups", SLUG, "players", "with-attributes"]
    queryClient.setQueryData(listKey, { players: everyone })
    const works = api.handlers[LIST]
    let answerLate: (response: Response) => void = () => {}
    api.handlers[LIST] = () => new Promise<Response>((resolve) => (answerLate = resolve))
    void queryClient.invalidateQueries({ queryKey: ["groups", SLUG, "players", "attributes"] })
    await waitFor(() => expect(api.reads()).toHaveLength(2))
    if (works) api.handlers[LIST] = works

    tap("Dudu", "Alta")
    fireEvent.click(saveButton())
    expect(await screen.findByText("1 jogador avaliado.")).toBeDefined()
    await act(async () => answerLate(Response.json({ players: everyone })))

    expect(pressed("Dudu")).toEqual(["Alta", "Meio", "Normal"])
    const cached = queryClient.getQueryData<{ players: PlayerWithAttributes[] }>(listKey)
    expect(cached?.players.find(({ id }) => id === dudu.id)).toMatchObject({ skill: "high", attributesRatedAt: NOW })
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
  })
})

/** For the access that is read again. */
function stillSignedIn() {
  session.getSession.mockResolvedValue({ data: SESSION, error: null })
}
