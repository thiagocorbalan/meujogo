import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, Venue } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { COURTS_PATH, courtOf } from "../../../../../../../../features/courts/test-support"
import { SESSION } from "../../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { expectChangeNotice, signInOnAnotherTab } from "../../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", id: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug, id: navigation.id }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "courts", navigation.id],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const LIST = `GET ${COURTS_PATH}`
const LIST_KEY = ["groups", SLUG, "courts", "list"]
const PATH = `/g/${SLUG}/manage/courts`
const routeOf = (method: string, court: Venue, action = "") => `${method} ${COURTS_PATH}/${court.id}${action}`

const arena = courtOf({ name: "Arena", isDefault: true })
const sesc = courtOf({ name: "Sesc Pompeia", address: "Rua Clélia, 93", mapsUrl: "https://maps.app.goo.gl/7kQ2" })
const PATCH = routeOf("PATCH", sesc)
const DELETE = routeOf("DELETE", sesc)
const ARCHIVE = routeOf("POST", sesc, "/archive")

beforeEach(() => {
  navigation.slug = SLUG
  auth.getSession.mockResolvedValue({ data: SESSION, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

async function open(court: Venue, handlers: Parameters<typeof stubApi>[0] = {}, role: GroupRole = "admin") {
  navigation.id = court.id
  const venues = [arena, sesc].map((other) => (other.id === court.id ? court : other))
  const api = stubApi({ [LIST]: () => Response.json({ venues }), ...handlers })
  const queryClient = renderInGroup(<Page />, role)
  await waitFor(() => expect(screen.queryByRole("status", { name: "Carregando" })).toBeNull())
  return { api, queryClient }
}

const field = (label: string) => screen.getByRole<HTMLInputElement>("textbox", { name: label })
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const dialog = () => within(screen.getByRole("alertdialog"))
const routes = (api: ReturnType<typeof stubApi>) => api.writes().map(({ route }) => route)
const byDefault = () => screen.getByRole("switch", { name: "Quadra padrão" })

async function choose(action: string) {
  click("Mais opções")
  fireEvent.click(await screen.findByRole("menuitem", { name: action }))
  await screen.findByRole("alertdialog")
}

describe("editing", () => {
  test("CA1: sends only what changed", async () => {
    const { api } = await open(sesc, { [PATCH]: () => Response.json({ ...sesc, name: "Sesc" }) })
    expect(screen.getByRole("heading", { level: 1, name: "Sesc Pompeia" })).toBeDefined()

    type("Nome", "Sesc")
    click("Salvar")

    expect(await screen.findByText("Quadra salva.")).toBeDefined()
    expect(api.writes()).toEqual([{ route: PATCH, body: { name: "Sesc" } }])
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PATH)
  })

  test("CA1: saves the vests in the order and in the groups they were left", async () => {
    const [yellow, red, black] = sesc.vestSet
    const blue = { name: "Azul", hex: "#2F6FD6", isDefault: false }
    const { api } = await open({ ...sesc, vestSet: [...sesc.vestSet, blue] }, { [PATCH]: () => Response.json(sesc) })

    click("Subir Preto")
    click("Passar Amarelo para extras")
    click("Subir Amarelo")
    click("Salvar")

    await screen.findByText("Quadra salva.")
    expect(api.writes()).toEqual([
      { route: PATCH, body: { vestSet: [black, red, { ...yellow, isDefault: false }, blue] } },
    ])
  })

  test("says that the courts are busy, keeps what was typed and lets it be sent again", async () => {
    const BUSY = "Muita coisa mudando nas quadras agora. Tenta de novo."
    const { api } = await open(sesc, { [PATCH]: () => refusal(503, "venues_busy", BUSY) })
    type("Nome", "Sesc")
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toBe(BUSY)
    api.handlers[PATCH] = () => Response.json({ ...sesc, name: "Sesc" })
    click("Salvar")
    await screen.findByText("Quadra salva.")
  })

  test("CA1: marking it as the default asks only that", async () => {
    const DEFAULT = routeOf("POST", sesc, "/default")
    const { api } = await open(sesc, { [DEFAULT]: () => Response.json({ ...sesc, isDefault: true }) })

    fireEvent.click(byDefault())
    click("Salvar")

    await screen.findByText("Quadra salva.")
    expect(routes(api)).toEqual([DEFAULT])
  })

  test("CA2: shows the missing colors when they stop the court from being the default", async () => {
    await open(sesc, {
      [routeOf("POST", sesc, "/default")]: () =>
        Response.json(
          {
            code: "not_enough_default_vests",
            message: "Faltam cores para o máximo de times do grupo.",
            details: { fields: { vestSet: ["Faltam cores: o grupo joga com até 4 times."] } },
          },
          { status: 400 }
        ),
    })

    fireEvent.click(byDefault())
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toBe("Faltam cores: o grupo joga com até 4 times.")
    expect(navigation.replace).not.toHaveBeenCalled()
  })

  test("CA1: the default one is locked, and says how to change it", async () => {
    await open(arena)

    expect(byDefault().getAttribute("aria-checked")).toBe("true")
    expect(byDefault().getAttribute("aria-disabled")).toBe("true")
    expect(screen.getByText("Para trocar, marque outra quadra como padrão.")).toBeDefined()
  })

  test("saving without a change goes back to the list and asks nothing of the API", async () => {
    const { api } = await open(sesc)
    click("Salvar")

    expect(navigation.replace).toHaveBeenCalledWith(PATH)
    expect(api.writes()).toEqual([])
  })

  test("a list that is read again does not erase what was typed, and brings the rest", async () => {
    const { queryClient } = await open(sesc)
    type("Nome", "Sesc do Dudu")

    act(() => {
      queryClient.setQueryData(LIST_KEY, [arena, { ...sesc, name: "Outro nome", address: "Rua Nova, 1" }])
    })

    await waitFor(() => expect(field("Endereço").value).toBe("Rua Nova, 1"))
    expect(field("Nome").value).toBe("Sesc do Dudu")
  })

  test("keeps the form when somebody else deletes the court while it is being edited", async () => {
    const { queryClient } = await open(sesc, { [PATCH]: () => refusal(404, "not_found", "Não encontramos o que você procurou.") })
    type("Nome", "Sesc do Dudu")

    act(() => {
      queryClient.setQueryData(LIST_KEY, [arena])
    })
    click("Salvar")

    expect((await screen.findByRole("alert")).textContent).toBe("Não encontramos o que você procurou.")
    expect(field("Nome").value).toBe("Sesc do Dudu")
  })
})

test("says when there is no such court, with the way back", async () => {
  await open(courtOf({ name: "De outro grupo" }))

  expect(await screen.findByText("Não encontramos essa quadra.")).toBeDefined()
  expect(screen.getByRole("link", { name: "Ver quadras" }).getAttribute("href")).toBe(PATH)
  expect(screen.queryByRole("button", { name: "Mais opções" })).toBeNull()
})

describe("archiving and deleting", () => {
  test("archives after a confirmation, keeps the screen and gives the keyboard back to the menu", async () => {
    const { api } = await open(sesc, { [ARCHIVE]: () => Response.json({ ...sesc, isArchived: true }) })
    api.handlers[LIST] = () => Response.json({ venues: [arena, { ...sesc, isArchived: true }] })
    type("Nome", "Sesc do Dudu")

    await choose("Arquivar")
    expect(api.writes()).toEqual([])
    fireEvent.click(dialog().getByRole("button", { name: "Arquivar" }))

    expect(await screen.findByText("Quadra arquivada")).toBeDefined()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Mais opções" })))
    expect(field("Nome").value).toBe("Sesc do Dudu")
    expect(screen.queryByRole("switch")).toBeNull()
  })

  test("forgets a default that was not saved when the court is archived", async () => {
    const UNARCHIVE = routeOf("POST", sesc, "/unarchive")
    const archived = { ...sesc, isArchived: true }
    const { api } = await open(sesc, {
      [ARCHIVE]: () => Response.json(archived),
      [UNARCHIVE]: () => Response.json(sesc),
    })
    api.handlers[LIST] = () => new Promise(() => {})
    fireEvent.click(byDefault())
    await choose("Arquivar")
    fireEvent.click(dialog().getByRole("button", { name: "Arquivar" }))
    fireEvent.click(await screen.findByRole("button", { name: "Desarquivar" }))

    await screen.findByText("Quadra desarquivada.")
    expect(byDefault().getAttribute("aria-checked")).toBe("false")
    click("Salvar")
    expect(navigation.replace).toHaveBeenCalledWith(PATH)
    expect(routes(api)).toEqual([ARCHIVE, UNARCHIVE])
    expect(screen.queryByText("Quadra salva.")).toBeNull()
  })

  test("does not say it saved an archived court that did not change", async () => {
    const { queryClient } = await open(sesc)
    fireEvent.click(byDefault())
    act(() => {
      queryClient.setQueryData(LIST_KEY, [arena, { ...sesc, isArchived: true }])
    })
    expect(await screen.findByText("Ela não é mais usada, e o histórico fica.")).toBeDefined()

    click("Salvar")

    expect(navigation.replace).toHaveBeenCalledWith(PATH)
    expect(screen.queryByText("Quadra salva.")).toBeNull()
  })

  test("deletes after a confirmation, once even with two taps", async () => {
    const { api } = await open(sesc, { [DELETE]: () => new Response(null, { status: 204 }) })

    await choose("Excluir")
    const confirm = dialog().getByRole("button", { name: "Excluir" })
    fireEvent.click(confirm)
    fireEvent.click(confirm)

    expect(await screen.findByText("Quadra excluída.")).toBeDefined()
    expect(routes(api)).toEqual([DELETE])
    expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PATH)
    expect(screen.queryByText("Não encontramos essa quadra.")).toBeNull()
  })

  test("CA3: with sessions, offers to archive instead", async () => {
    const { api } = await open(sesc, {
      [DELETE]: () => refusal(409, "venue_has_sessions", "Essa quadra tem jogos no histórico. Dá para arquivar."),
      [ARCHIVE]: () => Response.json({ ...sesc, isArchived: true }),
    })
    await choose("Excluir")
    fireEvent.click(dialog().getByRole("button", { name: "Excluir" }))

    await screen.findByRole("alertdialog", { name: "Essa quadra tem jogos no histórico" })
    expect(dialog().getByText("Dá para arquivar: ela sai da lista e o histórico fica.")).toBeDefined()
    expect(dialog().queryByRole("alert")).toBeNull()
    fireEvent.click(dialog().getByRole("button", { name: "Arquivar" }))

    await waitFor(() => expect(routes(api)).toEqual([DELETE, ARCHIVE]))
  })

  test("CA3: with sessions and already archived, has nothing else to offer", async () => {
    await open(
      { ...sesc, isArchived: true },
      { [DELETE]: () => refusal(409, "venue_has_sessions", "Essa quadra tem jogos no histórico. Dá para arquivar.") }
    )
    await choose("Excluir")
    fireEvent.click(dialog().getByRole("button", { name: "Excluir" }))

    await screen.findByRole("alertdialog", { name: "Essa quadra tem jogos no histórico" })
    expect(dialog().getAllByRole("button").map((button) => button.textContent)).toEqual(["Fechar"])
  })

  test.each([
    ["Arquivar", "Marque outra como padrão antes de arquivar."],
    ["Excluir", "Marque outra como padrão antes de excluir."],
  ])("CA4: %s the default one asks to mark another, without calling the API", async (action, text) => {
    const { api } = await open(arena)

    await choose(action)

    expect(screen.getByRole("alertdialog", { name: "Essa é a quadra padrão" })).toBeDefined()
    expect(dialog().getByText(text)).toBeDefined()
    expect(dialog().getByRole("link", { name: "Ver quadras" }).getAttribute("href")).toBe(PATH)
    expect(api.writes()).toEqual([])
  })

  test("CA4: the refusal of the API leads to the same question", async () => {
    await open(sesc, {
      [ARCHIVE]: () => refusal(409, "default_venue_required", "Essa é a quadra padrão. Marque outra como padrão antes."),
    })
    await choose("Arquivar")
    fireEvent.click(dialog().getByRole("button", { name: "Arquivar" }))

    expect(await screen.findByRole("alertdialog", { name: "Essa é a quadra padrão" })).toBeDefined()
    expect(dialog().getByText("Marque outra como padrão antes de arquivar.")).toBeDefined()
  })

  test("says why it failed inside the question", async () => {
    await open(sesc, { [DELETE]: () => Promise.reject(new TypeError("Failed to fetch")) })
    await choose("Excluir")
    fireEvent.click(dialog().getByRole("button", { name: "Excluir" }))

    expect((await dialog().findByRole("alert")).textContent).toBe("Sem conexão. Tenta de novo em instantes.")
  })

  test("unarchives, and does not drop the keyboard with the button", async () => {
    const UNARCHIVE = routeOf("POST", sesc, "/unarchive")
    const { api } = await open({ ...sesc, isArchived: true }, { [UNARCHIVE]: () => Response.json(sesc) })
    api.handlers[LIST] = () => Response.json({ venues: [arena, sesc] })
    expect(screen.getByText("Quadra arquivada")).toBeDefined()

    screen.getByRole("button", { name: "Desarquivar" }).focus()
    click("Desarquivar")

    expect(await screen.findByText("Quadra desarquivada.")).toBeDefined()
    expect(screen.queryByText("Quadra arquivada")).toBeNull()
    expect(routes(api)).toEqual([UNARCHIVE])
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }))
  })
})

describe("when somebody else signed in on another tab", () => {
  const confirmWith = (name: string) => async () => {
    await choose(name)
    fireEvent.click(dialog().getByRole("button", { name }))
  }
  const rename = () => {
    type("Nome", "Sesc")
    click("Salvar")
  }

  test.each([
    ["saves", sesc, rename, "A quadra não foi salva."],
    ["archives", sesc, confirmWith("Arquivar"), "A quadra não foi arquivada."],
    ["deletes", sesc, confirmWith("Excluir"), "A quadra não foi excluída."],
    ["unarchives", { ...sesc, isArchived: true }, () => click("Desarquivar"), "A quadra não foi desarquivada."],
  ])("%s nothing", async (_, court, write, unsaved) => {
    const { api, queryClient } = await open(court)
    await signInOnAnotherTab({ queryClient, ...api, ...auth })
    await write()

    await expectChangeNotice(unsaved)
    expect(api.writes()).toEqual([])
    expect(screen.queryByRole("alert")).toBeNull()
    expect(navigation.replace).not.toHaveBeenCalled()
  })
})

describe.each(["moderator", "player"] as const)("CA5: the %s", (role) => {
  test("reads the court, without any action", async () => {
    const vestSet = [...sesc.vestSet, { name: "Azul", hex: "#2F6FD6", isDefault: false }]
    await open({ ...sesc, vestSet }, {}, role)

    expect(screen.getAllByRole("definition").map((value) => value.textContent)).toEqual([
      "Sesc Pompeia",
      "Rua Clélia, 93",
      "Abrir no mapa",
    ])
    expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(["1Amarelo", "2Vermelho", "3Preto", "Azul"])
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Voltar"])
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  test("opens the map in another tab, without telling it where it came from", async () => {
    await open(sesc, {}, role)

    const link = screen.getByRole("link", { name: "Abrir no mapa" })
    expect(link.getAttribute("href")).toBe("https://maps.app.goo.gl/7kQ2")
    expect(link.getAttribute("target")).toBe("_blank")
    expect(link.getAttribute("rel")).toBe("noopener noreferrer")
  })

  test("sees that it is archived, and cannot bring it back", async () => {
    await open({ ...sesc, isArchived: true }, {}, role)

    expect(screen.getByText("Quadra arquivada")).toBeDefined()
    expect(screen.queryByRole("button", { name: "Desarquivar" })).toBeNull()
  })
})
