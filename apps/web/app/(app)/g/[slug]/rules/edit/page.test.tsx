import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { GroupRole, GroupRules } from "@meujogo/shared"
import { RulesText } from "@meujogo/ui/components/mj/rules-text"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../../../../../lib/query-client"
import { groupsAs } from "../../../../../../features/group-shell/testing"
import { refusal, renderInGroup, SLUG, stubApi } from "../../../../../../features/players/test-support"
import { NO_RULES, RULES_PATH, rulesOf } from "../../../../../../features/rules/test-support"
import Page from "./page"

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }))
const session = vi.hoisted(() => ({ getSession: vi.fn(() => new Promise(() => {})) }))

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "racha-do-bolinha" }),
  useRouter: () => router,
  useSelectedLayoutSegments: () => ["rules", "edit"],
}))
vi.mock("../../../../../../lib/auth-client", () => ({ authClient: session }))

const GET = `GET ${RULES_PATH}`
const PUT = `PUT ${RULES_PATH}`
const KEY = ["groups", SLUG, "rules"]
const READING = `/g/${SLUG}/rules`
const SAVED = "Regras salvas. A turma vai ver o aviso."

// The first import of the editor is slow, and would count in the time of the first test.
beforeAll(async () => {
  await import("@meujogo/ui/components/mj/rules-editor")
}, 30_000)
beforeEach(() => vi.clearAllMocks())
afterEach(() => {
  toast.dismiss()
  cleanup()
  vi.unstubAllGlobals()
})

type Answers = Parameters<typeof stubApi>[0]

async function open(rules: GroupRules, { role = "admin", ...answers }: { role?: GroupRole; put?: Answers[string] } = {}) {
  const api = stubApi({ [GET]: () => Response.json(rules), [PUT]: answers.put ?? (() => Response.json(rulesOf("salvo", { version: 4 }))) })
  const queryClient = renderInGroup(<Page />, role)
  await screen.findByRole("textbox", { name: "Regras" })
  return { ...api, queryClient }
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

    expect(await screen.findByText("Só quem é admin edita as regras.")).toBeDefined()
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

    expect(await screen.findByText(/^Você não é mais admin/)).toBeDefined()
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
    fireEvent.click(await screen.findByRole("button", { name: "Tentar de novo" }))

    expect(await screen.findByRole("textbox", { name: "Regras" })).toBeDefined()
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

    expect(await screen.findByText(SAVED)).toBeDefined()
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

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1))
    expect(router.replace).not.toHaveBeenCalled()
  })

  test("two taps save once", async () => {
    const { writes } = await open(NO_RULES, { put: () => new Promise(() => {}) })
    write("a")
    fireEvent.click(save())
    fireEvent.click(save())

    await waitFor(() => expect(save().getAttribute("aria-busy")).toBe("true"))
    expect(field().readOnly).toBe(true)
    expect(writes()).toHaveLength(1)
  })

  test("a failure keeps the text and can be tried again", async () => {
    const answers = [refusal(500, "internal", "Deu ruim aqui."), Response.json(rulesOf("a"))]
    await open(NO_RULES, { put: () => answers.shift() ?? Response.error() })
    write("a")
    fireEvent.click(save())
    expect(await screen.findByText("Deu ruim aqui.")).toBeDefined()
    expect(field().value).toBe("a")

    fireEvent.click(save())
    expect(await screen.findByText(SAVED)).toBeDefined()
  })

  test("an answer that got lost is not saved twice when the text is already there", async () => {
    const api = await open(NO_RULES, { put: () => Promise.reject(new TypeError("offline")) })
    api.handlers[GET] = () => Response.json(rulesOf("a", { version: 1 }))
    write("a")
    fireEvent.click(save())

    expect(await screen.findByText(SAVED)).toBeDefined()
    expect(api.writes()).toHaveLength(1)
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

  test("a text with nothing on it is not saved", async () => {
    const { writes } = await open(rulesOf("Antes"))
    write(" \n ")
    fireEvent.click(save())

    expect(await screen.findByText("Escreva as regras do grupo.")).toBeDefined()
    expect(writes()).toEqual([])
    write("Agora sim")
    expect(screen.queryByText("Escreva as regras do grupo.")).toBeNull()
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
    const dialog = within(await screen.findByRole("alertdialog", { name: "Sair sem salvar?" }))
    expect(dialog.getByText("Você perde o que mudou.")).toBeDefined()
    fireEvent.click(dialog.getByRole("button", { name: "Continuar editando" }))
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull())

    expect(router.replace).not.toHaveBeenCalled()
    expect(field().value).toBe("Digitado")
  })

  test("with a change, leaves when the person agrees", async () => {
    await open(rulesOf("Antes"))
    write("Digitado")
    back()
    fireEvent.click(await screen.findByRole("button", { name: "Sair" }))
    expect(router.replace).toHaveBeenCalledWith(READING)
  })
})

test("UC-33: a title, a list and a link made in the visual mode are read as they were written", async () => {
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  Element.prototype.getClientRects = () => [] as unknown as DOMRectList
  const { writes } = await open(NO_RULES)
  const paste = (html: string) =>
    fireEvent.paste(field(), {
      clipboardData: { getData: (type: string) => (type === "text/html" ? html : ""), files: [], types: ["text/html"] },
    })
  paste('<h1>Horário</h1><ul><li>Terça</li><li>Quinta</li></ul><p>Veja o <a href="https://a.com/x">mapa</a></p>')
  const inEditor = field().innerText ?? field().textContent
  fireEvent.click(save())
  await screen.findByText(SAVED)

  const { contentMd } = writes()[0].body as { contentMd: string }
  expect(contentMd).toBe("# Horário\n\n- Terça\n- Quinta\n\nVeja o [mapa](https://a.com/x)")
  cleanup()
  const { container } = render(<RulesText markdown={contentMd} />)
  expect(container.textContent?.replace(/\n/g, "")).toBe(inEditor)
  expect(screen.getByRole("heading", { name: "Horário" })).toBeDefined()
  expect(screen.getAllByRole("listitem")).toHaveLength(2)
  expect(screen.getByRole("link", { name: "mapa" }).getAttribute("href")).toBe("https://a.com/x")
})
