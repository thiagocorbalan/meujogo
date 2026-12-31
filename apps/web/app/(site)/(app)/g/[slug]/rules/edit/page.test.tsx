import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, GroupRules } from "@meujogo/shared"
import { RulesText } from "@meujogo/ui/components/mj/rules-text"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { stubLayout } from "@meujogo/ui/lib/testing"
import { useState } from "react"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../../../../../../lib/query-client"
import { groupsAs, SESSION } from "../../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../../features/players/test-support"
import { NO_RULES, RULES_PATH, rulesOf } from "../../../../../../../features/rules/test-support"
import { comeBackToTab, OTHER_SESSION, settle } from "../../../../../../../features/access/test-support"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["rules", "edit"],
}))
vi.mock("../../../../../../../lib/auth-client", () => ({ authClient: session }))

const GET = `GET ${RULES_PATH}`
const PUT = `PUT ${RULES_PATH}`
const KEY = ["groups", SLUG, "rules"]
const READING = `/g/${SLUG}/rules`
const SAVED = "Regras salvas. A turma vai ver o aviso."

// The first import of the editor is slow, and would count in the time of the first test.
beforeAll(async () => {
  await import("@meujogo/ui/components/mj/rules-editor")
}, 30_000)
beforeEach(() => {
  vi.clearAllMocks()
  stillSignedIn()
})
afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
})

// The screen has many parts to draw again, which takes long on a slow machine.
const SLOW = { timeout: 4_000 }
const stillSignedIn = () => session.getSession.mockResolvedValue({ data: SESSION, error: null })

type Answers = Parameters<typeof stubApi>[0]

async function open(rules: GroupRules, { role = "admin", ...answers }: { role?: GroupRole; put?: Answers[string] } = {}) {
  const api = stubApi({ [GET]: () => Response.json(rules), [PUT]: answers.put ?? (() => Response.json(rulesOf("salvo", { version: 4 }))) })
  const queryClient = renderInGroup(<Page />, role)
  await screen.findByRole("textbox", { name: "Regras" }, SLOW)
  return { ...api, queryClient }
}

/** The screen opened after another one that had already read the rules. */
function openWithCache(markdown: string) {
  function Entrance() {
    const [isOpen, setIsOpen] = useState(false)
    return isOpen ? <Page /> : <button onClick={() => setIsOpen(true)}>Abrir</button>
  }
  renderInGroup(<Entrance />, "admin").setQueryData(KEY, rulesOf(markdown))
  fireEvent.click(screen.getByRole("button", { name: "Abrir" }))
}

const field = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Regras" })
const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Salvar" })
function write(markdown: string) {
  const tab = screen.getByRole("tab", { name: "Markdown" })
  if (tab.getAttribute("aria-selected") !== "true") fireEvent.click(tab)
  fireEvent.change(field(), { target: { value: markdown } })
}

describe("by role", () => {
  test.each(["moderator", "player"] as const)("refuses %s, without loading anything", async (role) => {
    const { reads } = stubApi({})
    renderInGroup(<Page />, role)

    expect(await screen.findByText("Só quem é admin edita as regras.", {}, SLOW)).toBeDefined()
    expect(screen.getByRole("link", { name: "Ver regras" }).getAttribute("href")).toBe(READING)
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(reads()).toEqual([])
  })

  test("who loses the role keeps the text, but cannot save", async () => {
    const { queryClient } = await open(rulesOf("Antes"))
    write("Digitado")
    act(() => {
      queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, groups: groupsAs("player") }))
    })

    expect(await screen.findByText(/^Você não é mais admin/, {}, SLOW)).toBeDefined()
    expect(field().value).toBe("Digitado")
    expect(save().disabled).toBe(true)
  })
})

describe("opening", () => {
  test("loads what is saved, with the counter and nothing to save yet", async () => {
    await open(rulesOf("Chegar ⚽"))

    expect(field().textContent).toBe("Chegar ⚽")
    expect(screen.getByText("de").textContent).toBe("8 de 20.000")
    expect(save().disabled).toBe(true)
  })

  test("when it fails, reads again on request", async () => {
    const answers = [refusal(400, "bad", "Não."), Response.json(NO_RULES)]
    stubApi({ [GET]: () => answers.shift() ?? Response.error() })
    renderInGroup(<Page />, "admin")
    expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }, SLOW))

    expect(await screen.findByRole("textbox", { name: "Regras" }, SLOW)).toBeDefined()
  })

  test("does not start from the cache, which can be older than what another admin just saved", async () => {
    let answer: (response: Response) => void = () => {}
    stubApi({ [GET]: () => new Promise<Response>((resolve) => (answer = resolve)) })
    openWithCache("Antes")
    expect(await screen.findByRole("status", { name: "Carregando" }, SLOW)).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()

    await act(async () => answer(Response.json(rulesOf("De outro admin", { version: 4 }))))
    expect((await screen.findByRole("textbox", { name: "Regras" }, SLOW)).textContent).toBe("De outro admin")
  })

  test("does not open the text of the cache when the reading fails", async () => {
    stubApi({ [GET]: () => refusal(400, "bad", "Não.") })
    openWithCache("Antes")

    expect(await screen.findByRole("button", { name: "Tentar de novo" }, SLOW)).toBeDefined()
    expect(screen.queryByRole("textbox")).toBeNull()
  })

  test("a newer version in the cache does not erase what was typed", async () => {
    const { queryClient } = await open(rulesOf("Antes"))
    write("Digitado")
    act(() => {
      queryClient.setQueryData(KEY, rulesOf("De outro admin", { version: 9 }))
    })
    expect(field().value).toBe("Digitado")
  })
})

describe("saving", () => {
  test("sends the Markdown, keeps the answer and goes to the reading", async () => {
    const { writes, queryClient } = await open(NO_RULES)
    write("a\r\nb")
    fireEvent.click(save())

    expect(await screen.findByText(SAVED, {}, SLOW)).toBeDefined()
    expect(writes()).toEqual([{ route: PUT, body: { contentMd: "a\nb" } }])
    expect(queryClient.getQueryData(KEY)).toEqual(rulesOf("salvo", { version: 4 }))
    expect(router.replace).toHaveBeenCalledWith(READING)
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("goes back when the reading is the screen before", async () => {
    await open(NO_RULES)
    const entries = [{ url: `http://localhost${READING}` }, { url: `http://localhost${READING}/edit` }]
    vi.stubGlobal("navigation", { canGoBack: true, currentEntry: { index: 1 }, entries: () => entries })
    write("a")
    fireEvent.click(save())

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1), SLOW)
    expect(router.replace).not.toHaveBeenCalled()
  })

  test("two taps save once", async () => {
    const { writes } = await open(NO_RULES, { put: () => new Promise(() => {}) })
    write("a")
    fireEvent.click(save())
    fireEvent.click(save())

    await waitFor(() => expect(save().getAttribute("aria-busy")).toBe("true"), SLOW)
    expect(field().readOnly).toBe(true)
    expect(writes()).toHaveLength(1)
  })

  test("a failure keeps the text and can be tried again", async () => {
    const answers = [refusal(500, "internal", "Deu ruim aqui."), Response.json(rulesOf("a"))]
    await open(NO_RULES, { put: () => answers.shift() ?? Response.error() })
    write("a")
    fireEvent.click(save())
    expect(await screen.findByText("Deu ruim aqui.", {}, SLOW)).toBeDefined()
    expect(field().value).toBe("a")

    fireEvent.click(save())
    expect(await screen.findByText(SAVED, {}, SLOW)).toBeDefined()
  })

  test("while somebody else saves, says so and keeps the text", async () => {
    const { writes } = await open(NO_RULES, { put: () => refusal(503, "rules_busy", "Outra pessoa está salvando.") })
    write("a")
    fireEvent.click(save())

    expect(await screen.findByText("Outra pessoa está salvando.", {}, SLOW)).toBeDefined()
    expect(field().value).toBe("a")
    expect(save().disabled).toBe(false)
    expect(writes()).toHaveLength(1)
  })

  test("an answer that got lost is not saved twice when the text is already there", async () => {
    const api = await open(NO_RULES, { put: () => Promise.reject(new TypeError("offline")) })
    api.handlers[GET] = () => Response.json(rulesOf("a", { version: 1 }))
    write("a")
    fireEvent.click(save())

    expect(await screen.findByText(SAVED, {}, SLOW)).toBeDefined()
    expect(api.writes()).toHaveLength(1)
  })
})

describe("who saves", () => {
  const OTHER_ACCOUNT = "Outra conta entrou neste navegador. O que você escreveu não foi salvo."

  test("a session that is over sends nothing, keeps the text and asks to sign in", async () => {
    const { writes } = await open(NO_RULES)
    write("Digitado")
    session.getSession.mockResolvedValue({ data: null, error: null })
    fireEvent.click(save())
    expect(await screen.findByRole("link", { name: "Entrar em outra aba" }, SLOW)).toBeDefined()
    expect(writes()).toEqual([])
    expect(field().value).toBe("Digitado")

    stillSignedIn()
    fireEvent.click(save())
    expect(await screen.findByText(SAVED, {}, SLOW)).toBeDefined()
    expect(writes()).toHaveLength(1)
  })

  test("another account that came in on another tab does not sign the text", async () => {
    const api = await open(NO_RULES)
    api.handlers["GET /groups"] = () => Response.json({ groups: groupsAs("admin") })
    write("Digitado")
    const marta = { ...SESSION, user: { ...SESSION.user, id: "u2", name: "Marta", email: "marta@example.com" } }
    session.getSession.mockResolvedValue({ data: marta, error: null })
    fireEvent.click(save())

    await waitFor(
      () => expect(api.queryClient.getQueryData(ACCESS_QUERY_KEY)).toMatchObject({ account: { email: "marta@example.com" } }),
      SLOW
    )
    await waitFor(() => expect(save().getAttribute("aria-busy")).toBeNull(), SLOW)
    expect(api.writes()).toEqual([])
    expect(await screen.findAllByText(OTHER_ACCOUNT, {}, SLOW)).toHaveLength(1)
  })

  test("the text being saved when another account comes in is not said to be lost", async () => {
    let answer: (response: Response) => void = () => {}
    const saving = new Promise<Response>((resolve) => (answer = resolve))
    const api = await open(NO_RULES, { put: () => saving })
    api.handlers["GET /groups"] = () => Response.json({ groups: groupsAs("admin") })
    write("Digitado")
    fireEvent.click(save())
    await waitFor(() => expect(api.writes()).toHaveLength(1), SLOW)
    session.getSession.mockResolvedValue(OTHER_SESSION)
    await comeBackToTab(api.queryClient)

    expect(await screen.findByText("Outra conta entrou neste navegador.", {}, SLOW)).toBeDefined()
    answer(Response.json(rulesOf("Digitado", { version: 1 })))
    await act(settle)
    expect(screen.getAllByText(/Outra conta/)).toHaveLength(1)
    expect(screen.queryByText(/não foi salvo|Regras salvas/)).toBeNull()
  })

  test("the text already saved is not said to be lost while the next screen does not open", async () => {
    const api = await open(NO_RULES)
    api.handlers["GET /groups"] = () => Response.json({ groups: groupsAs("admin") })
    write("Digitado")
    fireEvent.click(save())
    await screen.findByText(SAVED, {}, SLOW)
    session.getSession.mockResolvedValue(OTHER_SESSION)
    await comeBackToTab(api.queryClient)

    expect(api.queryClient.getQueryData(ACCESS_QUERY_KEY)).toMatchObject({ account: { email: OTHER_SESSION.data.user.email } })
    expect(screen.queryByText(/Outra conta/)).toBeNull()
  })

  test("the text that nobody was saving is said to be lost when another account comes in", async () => {
    const api = await open(NO_RULES)
    api.handlers["GET /groups"] = () => Response.json({ groups: groupsAs("admin") })
    write("Digitado")
    session.getSession.mockResolvedValue(OTHER_SESSION)
    await comeBackToTab(api.queryClient)

    expect(await screen.findAllByText(OTHER_ACCOUNT, {}, SLOW)).toHaveLength(1)
    expect(api.writes()).toEqual([])
  })

  test("says nothing about the text when the account changes without a change on it", async () => {
    const { queryClient } = await open(NO_RULES)
    const marta = { name: "Marta", email: "marta@example.com", image: null }
    await act(async () => void queryClient.setQueryData(ACCESS_QUERY_KEY, (access: object) => ({ ...access, account: marta })))
    expect(screen.queryByText(OTHER_ACCOUNT)).toBeNull()
  })
})

describe("the limit", () => {
  const TOO_LONG = "Passou do limite de 20 mil caracteres."

  test("20 thousand characters are saved, and one more is not", async () => {
    const { writes } = await open(NO_RULES)
    write("⚽".repeat(20_000))
    expect(save().disabled).toBe(false)
    expect(screen.queryByText(TOO_LONG)).toBeNull()

    write("⚽".repeat(20_001))
    expect(screen.getByText("de").textContent).toBe("20.001 de 20.000")
    expect(save().disabled).toBe(true)
    const message = screen.getByText(TOO_LONG).closest("[id]")
    expect(field().getAttribute("aria-describedby")?.split(" ")).toContain(message?.id)
    fireEvent.click(save())
    expect(writes()).toEqual([])
  })
})

describe("clearing the rules", () => {
  const CLEARED = "Regras apagadas."
  const dialog = async () => within(await screen.findByRole("alertdialog", { name: "Apagar as regras?" }, SLOW))
  const confirm = async () => fireEvent.click((await dialog()).getByRole("button", { name: "Apagar regras" }))
  const cleared = () => Response.json(NO_RULES)

  test("asks first, saves an empty text and goes to the reading", async () => {
    const { writes, queryClient } = await open(rulesOf("Antes"), { put: cleared })
    write("")
    fireEvent.click(save())

    expect(
      (await dialog()).getByText("O grupo fica sem regras. Quem entrar pelo convite não precisa mais aceitar nada.")
    ).toBeDefined()
    expect(writes()).toEqual([])
    await confirm()

    expect(await screen.findByText(CLEARED, {}, SLOW)).toBeDefined()
    expect(screen.queryByText(SAVED)).toBeNull()
    expect(writes()).toEqual([{ route: PUT, body: { contentMd: "" } }])
    expect(queryClient.getQueryData(KEY)).toEqual(NO_RULES)
    expect(router.replace).toHaveBeenCalledWith(READING)
  })

  test("two taps on the answer clear once", async () => {
    const { writes } = await open(rulesOf("Antes"), { put: () => new Promise(() => {}) })
    write("")
    fireEvent.click(save())
    const button = (await dialog()).getByRole("button", { name: "Apagar regras" })
    fireEvent.click(button)
    fireEvent.click(button)

    await waitFor(() => expect(save().getAttribute("aria-busy")).toBe("true"), SLOW)
    expect(writes()).toHaveLength(1)
  })

  test("giving up sends nothing, and the screen stays as it was", async () => {
    const { writes } = await open(rulesOf("Antes"))
    write("")
    fireEvent.click(save())
    fireEvent.click((await dialog()).getByRole("button", { name: "Cancelar" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull(), SLOW)

    expect(writes()).toEqual([])
    expect(router.replace).not.toHaveBeenCalled()
    expect(field().value).toBe("")
    expect(save().disabled).toBe(false)
  })

  test("the visual mode clears too, also when an empty list is left", async () => {
    const { writes } = await open(rulesOf("- Antes"), { put: cleared })
    const restoreLayout = stubLayout()
    fireEvent.keyDown(field(), { key: "a", ctrlKey: true })
    fireEvent.keyDown(field(), { key: "Backspace" })
    restoreLayout()
    fireEvent.click(save())
    await confirm()

    await screen.findByText(CLEARED, {}, SLOW)
    expect(writes()).toEqual([{ route: PUT, body: { contentMd: "" } }])
  })

  test.each([
    ["spaces and lines", " \n "],
    ["more spaces than the limit", " ".repeat(20_001)],
    ["an invisible character", "\u200b"],
    ["an empty list", "-"],
    ["an empty quote", "> "],
    ["an empty title", "#"],
  ])("%s shows nothing, so it clears", async (_, markdown) => {
    const { writes } = await open(rulesOf("Antes"), { put: cleared })
    write(markdown)
    expect(screen.getByText("de").textContent).toBe("0 de 20.000")
    fireEvent.click(save())
    await confirm()

    await screen.findByText(CLEARED, {}, SLOW)
    expect(writes()).toEqual([{ route: PUT, body: { contentMd: "" } }])
  })

  test.each(["  \n", "\u200b", "-"])("without rules, %j is nothing to save nor to lose", async (markdown) => {
    await open(NO_RULES)
    write(markdown)
    expect(save().disabled).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Voltar" }))
    expect(router.replace).toHaveBeenCalledWith(READING)
    expect(screen.queryByRole("alertdialog")).toBeNull()
  })

  test("a failure keeps the rules, says why and can be tried again", async () => {
    const answers = [refusal(500, "internal", "Deu ruim aqui."), cleared()]
    await open(rulesOf("Antes"), { put: () => answers.shift() ?? Response.error() })
    write("")
    fireEvent.click(save())
    await confirm()
    expect(await screen.findByText("Deu ruim aqui.", {}, SLOW)).toBeDefined()
    expect(router.replace).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull(), SLOW)

    fireEvent.click(save())
    await confirm()
    expect(await screen.findByText(CLEARED, {}, SLOW)).toBeDefined()
  })

  test("an answer that got lost is a success when the rules are gone", async () => {
    const api = await open(rulesOf("Antes"), { put: () => Promise.reject(new TypeError("offline")) })
    api.handlers[GET] = cleared
    write("")
    fireEvent.click(save())
    await confirm()

    expect(await screen.findByText(CLEARED, {}, SLOW)).toBeDefined()
    expect(api.writes()).toHaveLength(1)
  })

  test.each([
    ["the rules are still there", () => Response.json(rulesOf("Antes"))],
    ["nobody can tell", () => refusal(400, "bad", "Não.")],
  ])("an answer that got lost is a failure when %s", async (_, answer) => {
    const api = await open(rulesOf("Antes"), { put: () => Promise.reject(new TypeError("offline")) })
    api.handlers[GET] = answer
    write("")
    fireEvent.click(save())
    await confirm()

    expect(await screen.findByRole("alert", {}, SLOW)).toBeDefined()
    expect(screen.queryByText(CLEARED)).toBeNull()
    expect(router.replace).not.toHaveBeenCalled()
  })

  test("who is not an admin any more gets the refusal", async () => {
    const api = await open(rulesOf("Antes"), { put: () => refusal(403, "forbidden", "Só admin pode.") })
    api.handlers["GET /groups"] = () => Response.json({ groups: groupsAs("player") })
    write("")
    fireEvent.click(save())
    await confirm()

    expect(await screen.findByText("Só admin pode.", {}, SLOW)).toBeDefined()
    expect(await screen.findByText(/^Você não é mais admin/, {}, SLOW)).toBeDefined()
    expect(save().disabled).toBe(true)
  })

  test("writing again after that saves as any other text", async () => {
    const { writes } = await open(NO_RULES, { put: () => Response.json(rulesOf("De volta", { version: 5 })) })
    write("De volta")
    fireEvent.click(save())

    expect(await screen.findByText(SAVED, {}, SLOW)).toBeDefined()
    expect(screen.queryByRole("alertdialog")).toBeNull()
    expect(writes()).toEqual([{ route: PUT, body: { contentMd: "De volta" } }])
  })
})

describe("leaving", () => {
  const back = () => fireEvent.click(screen.getByRole("button", { name: "Voltar" }))

  test("without a change, does not ask", async () => {
    await open(rulesOf("Antes"))
    write("Outro")
    write("Antes")
    back()
    expect(router.replace).toHaveBeenCalledWith(READING)
  })

  test("with a change, asks and keeps the text of who stays", async () => {
    await open(rulesOf("Antes"))
    write("Digitado")
    back()
    const dialog = within(await screen.findByRole("alertdialog", { name: "Sair sem salvar?" }, SLOW))
    expect(dialog.getByText("Você perde o que mudou.")).toBeDefined()
    fireEvent.click(dialog.getByRole("button", { name: "Continuar editando" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull(), SLOW)

    expect(router.replace).not.toHaveBeenCalled()
    expect(field().value).toBe("Digitado")
  })

  test("with a change, leaves when the person agrees", async () => {
    await open(rulesOf("Antes"))
    write("Digitado")
    back()
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }, SLOW))
    expect(router.replace).toHaveBeenCalledWith(READING)
  })
})

describe("UC-33: a title, a list and a link made in the visual mode", () => {
  const HTML = '<h1>Horário</h1><ul><li>Terça</li><li>Quinta</li></ul><p>Veja o <a href="https://a.com/x">mapa</a></p>'
  const MARKDOWN = "# Horário\n\n- Terça\n- Quinta\n\nVeja o [mapa](https://a.com/x)"
  let restoreLayout: () => void
  beforeAll(() => {
    restoreLayout = stubLayout()
  })
  afterAll(() => restoreLayout())

  const lookOf = (root: Element) =>
    [...root.querySelectorAll("h2, li, a")].map((element) => [element.tagName, element.textContent, element.getAttribute("href")])
  const LOOK = [
    ["H2", "Horário", null],
    ["LI", "Terça", null],
    ["LI", "Quinta", null],
    ["A", "mapa", "https://a.com/x"],
  ]

  test("are saved as they were written", async () => {
    const { writes } = await open(NO_RULES)
    fireEvent.paste(field(), {
      clipboardData: { getData: (type: string) => (type === "text/html" ? HTML : ""), files: [], types: ["text/html"] },
    })
    expect(lookOf(field())).toEqual(LOOK)
    fireEvent.click(save())
    await screen.findByText(SAVED, {}, SLOW)

    expect(writes()).toEqual([{ route: PUT, body: { contentMd: MARKDOWN } }])
  })

  test("are read as they were written", () => {
    expect(lookOf(render(<RulesText markdown={MARKDOWN} />).container)).toEqual(LOOK)
  })
})
