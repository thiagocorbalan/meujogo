import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { DEFAULT_VEST_SET, type GroupRole, type Venue } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { COURTS_PATH, courtOf } from "../../../../../../../../features/courts/test-support"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../../features/players/test-support"
import { groupsAs, SESSION } from "../../../../../../../../features/group-shell/testing"
import { ACCESS_QUERY_KEY } from "../../../../../../../../lib/query-client"
import { expectChangeNotice, OTHER_SESSION, settle, signInOnAnotherTab } from "../../../../../../../../features/access/test-support"
import Page from "./page"

const navigation = vi.hoisted(() => ({ slug: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const auth = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: navigation.slug }),
  useRouter: () => navigation,
  useSelectedLayoutSegments: () => ["manage", "courts", "new"],
}))
vi.mock("../../../../../../../../lib/auth-client", () => ({ authClient: auth }))

const LIST = `GET ${COURTS_PATH}`
const CREATE = `POST ${COURTS_PATH}`
const PATH = `/g/${SLUG}/manage/courts`
const NOT_ENOUGH = "Faltam cores: o grupo joga com até 3 times."

const arena = courtOf({ name: "Arena", isDefault: true })
const sesc = courtOf({ name: "Sesc Pompeia" })
const DEFAULT = `POST ${COURTS_PATH}/${sesc.id}/default`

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

async function open(venues: Venue[] = [arena], handlers: Parameters<typeof stubApi>[0] = {}, role: GroupRole = "admin") {
  const api = stubApi({ [LIST]: () => Response.json({ venues }), ...handlers })
  const queryClient = renderInGroup(<Page />, role)
  await screen.findByRole("textbox", { name: "Nome" })
  return { api, queryClient }
}

const field = (label: string) => screen.getByRole<HTMLInputElement>("textbox", { name: label })
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } })
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const save = () => click("Salvar")
const routes = (api: ReturnType<typeof stubApi>) => api.writes().map(({ route }) => route)
const byDefault = () => screen.getByRole("switch", { name: "Quadra padrão" })

test("CA1: registers a court, starting with the default vests", async () => {
  const { api } = await open([arena], { [CREATE]: () => Response.json(sesc, { status: 201 }) })
  expect(screen.getByRole("heading", { level: 1, name: "Nova quadra" })).toBeDefined()

  type("Nome", " Sesc Pompeia ")
  type("Endereço", "Rua Clélia, 93")
  type("Link do mapa (opcional)", "https://maps.app.goo.gl/7kQ2")
  save()

  expect(await screen.findByText("Quadra salva.")).toBeDefined()
  expect(api.writes()).toEqual([
    {
      route: CREATE,
      body: {
        name: "Sesc Pompeia",
        address: "Rua Clélia, 93",
        mapsUrl: "https://maps.app.goo.gl/7kQ2",
        vestSet: DEFAULT_VEST_SET,
      },
    },
  ])
  expect(navigation.replace).toHaveBeenCalledExactlyOnceWith(PATH)
})

test("CA1: the first court is the default one, and the switch does not turn off", async () => {
  const { api } = await open([], { [CREATE]: () => Response.json({ ...sesc, isDefault: true }, { status: 201 }) })

  expect(byDefault().getAttribute("aria-checked")).toBe("true")
  fireEvent.click(byDefault())
  expect(byDefault().getAttribute("aria-checked")).toBe("true")
  type("Nome", "Sesc Pompeia")
  save()

  await screen.findByText("Quadra salva.")
  expect(routes(api)).toEqual([CREATE])
})

test("CA1: marks the new court as the default after creating it", async () => {
  const { api, queryClient } = await open([arena], {
    [CREATE]: () => Response.json(sesc, { status: 201 }),
    [DEFAULT]: () => Response.json({ ...sesc, isDefault: true }),
  })
  type("Nome", "Sesc Pompeia")
  fireEvent.click(byDefault())
  api.handlers[LIST] = () => new Promise(() => {})
  save()

  await screen.findByText("Quadra salva.")
  expect(routes(api)).toEqual([CREATE, DEFAULT])
  const cached = queryClient.getQueryData<Venue[]>(["groups", SLUG, "courts", "list"])
  expect(cached?.map(({ name, isDefault }) => [name, isDefault])).toEqual([
    ["Arena", false],
    ["Sesc Pompeia", true],
  ])
})

test("keeps the court when only marking it as the default fails, and tries only that again", async () => {
  const { api } = await open([arena], {
    [CREATE]: () => Response.json(sesc, { status: 201 }),
    [DEFAULT]: () => refusal(500, "internal_error", "Algo deu errado do nosso lado."),
  })
  type("Nome", "Sesc Pompeia")
  fireEvent.click(byDefault())
  save()

  expect((await screen.findByRole("alert")).textContent).toBe(
    "A quadra foi salva, mas não virou a padrão. Algo deu errado do nosso lado."
  )
  expect(field("Nome").value).toBe("Sesc Pompeia")
  expect(byDefault().getAttribute("aria-checked")).toBe("true")

  api.handlers[DEFAULT] = () => Response.json({ ...sesc, isDefault: true })
  save()
  await screen.findByText("Quadra salva.")
  expect(routes(api)).toEqual([CREATE, DEFAULT, DEFAULT])
})

describe("CA2: errors by field", () => {
  test("points at what the contract refuses, without asking the API", async () => {
    const { api } = await open()
    type("Link do mapa (opcional)", "javascript:alert(1)")
    save()

    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Dá um nome para a quadra.",
      "Cole um link que comece com http:// ou https://.",
    ])
    expect(document.activeElement).toBe(field("Nome"))
    expect(api.writes()).toEqual([])

    type("Nome", "Sesc")
    expect(screen.getAllByRole("alert")).toHaveLength(1)
  })

  test("shows the missing colors in the vest editor, keeps the rest and takes the keyboard there", async () => {
    await open([arena], {
      [CREATE]: () =>
        Response.json(
          {
            code: "not_enough_default_vests",
            message: "Faltam cores para o máximo de times do grupo.",
            details: { fields: { vestSet: [NOT_ENOUGH] } },
          },
          { status: 400 }
        ),
    })
    type("Nome", "Sesc Pompeia")
    click("Remover Preto")
    save()

    const alert = await screen.findByRole("alert")
    const editor = screen.getByRole("group", { name: "Coletes" })
    expect(alert.textContent).toBe(NOT_ENOUGH)
    expect(editor.contains(alert)).toBe(true)
    expect(document.activeElement).toBe(editor)
    expect(field("Nome").value).toBe("Sesc Pompeia")

    click("Passar Amarelo para extras")
    expect(screen.queryByText(NOT_ENOUGH)).toBeNull()
  })

  test("shows the error of a color in its row", async () => {
    await open([arena], {
      [CREATE]: () =>
        Response.json(
          { code: "validation_failed", message: "Confira.", details: { fields: { "vestSet.1.name": ["Já tem uma cor com esse nome."] } } },
          { status: 400 }
        ),
    })
    type("Nome", "Sesc")
    save()

    expect((await screen.findByRole("alert")).closest("li")?.textContent).toBe("2VermelhoJá tem uma cor com esse nome.")
  })

  test("refuses a repeated color before it enters the list", async () => {
    await open()
    click("Adicionar cor Extras para troca")
    const sheet = within(await screen.findByRole("dialog", { name: "Adicionar cor" }))
    fireEvent.change(sheet.getByRole("textbox", { name: "Cor personalizada" }), { target: { value: "#f2c200" } })
    fireEvent.change(sheet.getByRole("textbox", { name: "Nome da cor" }), { target: { value: "preto" } })
    fireEvent.click(sheet.getByRole("button", { name: "Adicionar" }))

    expect(sheet.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Essa cor já está na lista.",
      "Já tem uma cor com esse nome.",
    ])
  })
})

test("two taps at once send a single court", async () => {
  let answer: (response: Response) => void = () => {}
  const { api } = await open([arena], { [CREATE]: () => new Promise((resolve) => void (answer = resolve)) })
  type("Nome", "Sesc Pompeia")
  const form = field("Nome").closest("form")
  if (!form) throw new Error("There is no form")

  fireEvent.submit(form)
  fireEvent.submit(form)
  await waitFor(() => expect(api.writes()).toHaveLength(1))
  answer(Response.json(sesc, { status: 201 }))
  await screen.findByText("Quadra salva.")
  save()

  expect(api.writes()).toHaveLength(1)
  expect(navigation.replace).toHaveBeenCalledTimes(1)
})

describe("when the answer of the creation is lost", () => {
  const LOST = "Não deu para confirmar se a quadra entrou. Confira a lista antes de tentar de novo."
  const PATCH = `PATCH ${COURTS_PATH}/${sesc.id}`

  async function loseTheAnswer({ wasCreated }: { wasCreated: boolean }) {
    const venues = [arena]
    const opened = await open(venues, {
      [CREATE]: () => {
        if (wasCreated) venues.push(sesc)
        return Promise.reject(new TypeError("Failed to fetch"))
      },
    })
    type("Nome", "Sesc Pompeia")
    save()
    expect((await screen.findByRole("alert")).textContent).toBe(LOST)
    return opened
  }

  test("asks to check the list, and keeps what was typed", async () => {
    await loseTheAnswer({ wasCreated: true })

    expect(screen.getByRole("link", { name: "Ver a lista" }).getAttribute("href")).toBe(PATH)
    expect(field("Nome").value).toBe("Sesc Pompeia")
  })

  test("does not create it again when it is already in the list", async () => {
    const { api } = await loseTheAnswer({ wasCreated: true })

    save()

    await screen.findByText("Quadra salva.")
    expect(routes(api)).toEqual([CREATE])
  })

  test("sends only what changed since then to the one that was created", async () => {
    const { api } = await loseTheAnswer({ wasCreated: true })
    api.handlers[PATCH] = () => Response.json({ ...sesc, address: "Rua Clélia, 93" })

    type("Endereço", "Rua Clélia, 93")
    save()

    await screen.findByText("Quadra salva.")
    expect(api.writes().slice(1)).toEqual([{ route: PATCH, body: { address: "Rua Clélia, 93" } }])
  })

  test("still does not create it again when that change fails", async () => {
    const { api } = await loseTheAnswer({ wasCreated: true })
    api.handlers[PATCH] = () => refusal(500, "internal_error", "Algo deu errado do nosso lado.")
    type("Endereço", "Rua Clélia, 93")
    save()
    await screen.findByText("Algo deu errado do nosso lado.")

    api.handlers[PATCH] = () => Response.json({ ...sesc, address: "Rua Clélia, 93" })
    save()

    await screen.findByText("Quadra salva.")
    expect(routes(api)).toEqual([CREATE, PATCH, PATCH])
  })

  test("creates it when it never arrived", async () => {
    const { api } = await loseTheAnswer({ wasCreated: false })
    api.handlers[CREATE] = () => Response.json(sesc, { status: 201 })

    save()

    await screen.findByText("Quadra salva.")
    expect(routes(api)).toEqual([CREATE, CREATE])
  })

  test.each([
    ["creates nothing", false, undefined],
    ["changes nothing in the one that was created", true, "A última mudança não foi salva."],
  ])("%s when somebody else signs in while it looks for it", async (_, wasCreated, unsaved) => {
    const { api } = await loseTheAnswer({ wasCreated })
    type("Endereço", "Rua Clélia, 93")
    api.handlers[LIST] = () => {
      auth.getSession.mockResolvedValue(OTHER_SESSION)
      return Response.json({ venues: wasCreated ? [arena, sesc] : [arena] })
    }
    save()

    await expectChangeNotice(unsaved)
    expect(routes(api)).toEqual([CREATE])
  })

  test("does not say that it was not saved when somebody else signs in before the next try", async () => {
    const { api } = await loseTheAnswer({ wasCreated: true })
    auth.getSession.mockResolvedValue(OTHER_SESSION)
    save()

    await expectChangeNotice()
    expect(routes(api)).toEqual([CREATE])
  })

  test("still does not say so in another try, after a list without it", async () => {
    const { api, queryClient } = await loseTheAnswer({ wasCreated: false })
    queryClient.setQueryDefaults(ACCESS_QUERY_KEY, { retryDelay: 0 })
    api.handlers[LIST] = () => {
      auth.getSession.mockResolvedValue(OTHER_SESSION)
      return Response.json({ venues: [arena] })
    }
    save()
    await expectChangeNotice()

    save()
    await act(settle)
    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-busy")).toBeNull())
    await expectChangeNotice()
    expect(routes(api)).toEqual([CREATE])
  })

  test("tells only of the default one when the next try created it, and somebody else signs in", async () => {
    const { api } = await loseTheAnswer({ wasCreated: false })
    api.handlers[CREATE] = () => Response.json(sesc, { status: 201 })
    api.handlers[DEFAULT] = () => refusal(500, "internal_error", "Algo deu errado do nosso lado.")
    fireEvent.click(byDefault())
    save()
    await screen.findByText(/^A quadra foi salva, mas não virou a padrão\./)

    auth.getSession.mockResolvedValue(OTHER_SESSION)
    save()

    await expectChangeNotice("A quadra padrão não mudou.")
    expect(routes(api)).toEqual([CREATE, CREATE, DEFAULT])
  })

  test("sends nothing while the list cannot be read", async () => {
    const { api } = await loseTheAnswer({ wasCreated: true })
    api.handlers[LIST] = () => Promise.reject(new TypeError("Failed to fetch"))

    save()

    await waitFor(() => expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-busy")).toBeNull())
    expect(screen.getByRole("alert").textContent).toBe(LOST)
    expect(routes(api)).toEqual([CREATE])
  })
})

describe("what was typed survives", () => {
  test("the end of the session, with the sign-in in another tab", async () => {
    const { api, queryClient } = await open([arena], { [CREATE]: () => refusal(401, "unauthenticated", "Entre na sua conta.") })
    const readsBefore = api.reads().length
    type("Nome", "Sesc Pompeia")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."
    )
    expect(screen.getByRole("link", { name: "Entrar em outra aba" }).getAttribute("target")).toBe("_blank")
    expect(field("Nome").value).toBe("Sesc Pompeia")
    // Either of these would take the person to the sign-in, and the form with it.
    expect(queryClient.getQueryState(ACCESS_QUERY_KEY)?.isInvalidated).toBe(false)
    expect(api.reads()).toHaveLength(readsBefore)
  })

  test("the end of the session found before sending, which leaves no doubt about the court", async () => {
    const { api } = await open()
    auth.getSession.mockResolvedValue({ data: null, error: null })
    type("Nome", "Sesc Pompeia")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."
    )
    expect(field("Nome").value).toBe("Sesc Pompeia")
    expect(api.writes()).toEqual([])
  })

  test("the group the API no longer finds", async () => {
    const { api } = await open([arena], { [CREATE]: () => refusal(404, "not_found", "Não encontramos o que você procurou.") })
    const readsBefore = api.reads().length
    type("Nome", "Sesc Pompeia")
    save()

    expect((await screen.findByRole("alert")).textContent).toBe("Não encontramos o que você procurou.")
    expect(field("Nome").value).toBe("Sesc Pompeia")
    // Reading the list again would put the unavailable group in place of the form.
    expect(api.reads()).toHaveLength(readsBefore)
  })

  test("the loss of the role, and says so", async () => {
    const { queryClient } = await open([arena], { [CREATE]: () => refusal(403, "forbidden", "Você não tem permissão para isso.") })
    type("Nome", "Sesc Pompeia")
    save()
    expect((await screen.findByRole("alert")).textContent).toBe("Você não tem permissão para isso.")
    expect(queryClient.getQueryState(ACCESS_QUERY_KEY)?.isInvalidated).toBe(true)

    queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: groupsAs("player") }))

    expect(await screen.findByText(/^Você não é mais admin/)).toBeDefined()
    expect(field("Nome").value).toBe("Sesc Pompeia")
    expect(screen.getByRole("button", { name: "Salvar" }).hasAttribute("disabled")).toBe(true)
  })
})

test.each(["moderator", "player"] as const)("CA5: refuses the %s, with the way back to the list", async (role) => {
  stubApi({ [LIST]: () => Response.json({ venues: [arena] }) })
  renderInGroup(<Page />, role)

  expect(await screen.findByText("Só quem é admin adiciona quadras.")).toBeDefined()
  expect(screen.getByRole("link", { name: "Ver quadras" }).getAttribute("href")).toBe(PATH)
  expect(screen.queryByRole("textbox")).toBeNull()
  expect(screen.queryByRole("button", { name: "Salvar" })).toBeNull()
})

test("waits for the list, and offers to read it again when it fails", async () => {
  const api = stubApi({ [LIST]: () => refusal(400, "bad_request", "O pedido veio com dados inválidos.") })
  renderInGroup(<Page />, "admin")
  expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()

  await screen.findByText("Sem conexão. Tenta de novo em instantes.")
  api.handlers[LIST] = () => Response.json({ venues: [arena] })
  click("Tentar de novo")

  expect(await screen.findByRole("textbox", { name: "Nome" })).toBeDefined()
})

test("registers nothing when somebody else signed in on another tab", async () => {
  const { api, queryClient } = await open()
  await signInOnAnotherTab({ queryClient, ...api, ...auth })
  type("Nome", "Sesc Pompeia")
  save()

  await expectChangeNotice("A quadra não foi salva.")
  expect(api.writes()).toEqual([])
  expect(navigation.replace).not.toHaveBeenCalled()
})

describe("between saving the court and marking it as the default", () => {
  async function saveThen(session: unknown) {
    const { api } = await open([arena], {
      [CREATE]: () => {
        auth.getSession.mockResolvedValue(session)
        return Response.json(sesc, { status: 201 })
      },
    })
    type("Nome", "Sesc Pompeia")
    fireEvent.click(byDefault())
    save()
    return api
  }

  test("somebody else that signs in marks nothing, and is told only of that", async () => {
    const api = await saveThen(OTHER_SESSION)

    await expectChangeNotice("A quadra padrão não mudou.")
    expect(routes(api)).toEqual([CREATE])
    expect(screen.queryByRole("alert")).toBeNull()
  })

  test("a session that is over is not another account", async () => {
    const api = await saveThen({ data: null, error: null })

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /^A quadra foi salva, mas não virou a padrão\. Sua sessão acabou\./
    )
    expect(screen.queryByText(/Outra conta/)).toBeNull()
    expect(routes(api)).toEqual([CREATE])
  })
})
