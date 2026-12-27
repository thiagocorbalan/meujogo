import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { refusal } from "../players/test-support"
import { router } from "./navigation-testing"
import {
  alerts,
  browserGo,
  choose,
  click,
  creations,
  field,
  goToCourt,
  goToFormat,
  goToGoalkeeper,
  NAMELESS,
  next,
  openFlow,
  renderFlow,
  type,
  waitForStep,
} from "./testing"

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const GROUP_NAME = "Como se chama o grupo?"
const PERSON_NAME = "Como te chamam?"

describe("the name", () => {
  test("RN-230: is asked of the person only when the account has none", async () => {
    await openFlow()
    expect(screen.queryByRole("textbox", { name: PERSON_NAME })).toBeNull()
    expect(screen.queryByRole("button", { name: "Pular" })).toBeNull()

    cleanup()
    await openFlow({ me: NAMELESS })
    expect(screen.getAllByRole("textbox")).toEqual([field(PERSON_NAME), field(GROUP_NAME)])
  })

  test("cannot be empty, and takes the keyboard to the first field with an error", async () => {
    await openFlow({ me: NAMELESS })

    click("Continuar")

    expect(alerts()).toEqual(["Escreva como te chamam.", "Dá um nome para o grupo."])
    expect(document.activeElement).toBe(field(PERSON_NAME))
    type(PERSON_NAME, "Digão")
    expect(alerts()).toEqual(["Dá um nome para o grupo."])
  })

  test("RN-015, RN-151: has a limit, said in the field, that stops the flow", async () => {
    await openFlow({ me: NAMELESS })
    type(PERSON_NAME, "a".repeat(61))
    type(GROUP_NAME, "b".repeat(41))

    click("Continuar")

    expect(alerts()).toEqual([
      "O nome tem no máximo 60 caracteres.",
      "O nome do grupo tem no máximo 40 caracteres.",
    ])
    expect(window.location.search).toBe("")
    expect(field(GROUP_NAME).value).toHaveLength(41)
  })
})

describe("the answers", () => {
  test("need a goalkeeper option, with none marked at first", async () => {
    await openFlow()
    await goToGoalkeeper()
    expect(screen.getAllByRole("radio").map((radio) => radio.getAttribute("aria-checked"))).toEqual(["false", "false", "false"])

    click("Continuar")

    expect(alerts()).toEqual(["Escolha uma das opções."])
    expect(document.activeElement).toBe(screen.getAllByRole("radio")[0])
    choose("Sem goleiro fixo")
    expect(alerts()).toEqual([])
    await next(3)
  })

  test("start the format with 4 players and two in a row, from 3 to 11", async () => {
    await openFlow()
    await goToFormat()
    expect(field("Quantos jogam na linha por time?").value).toBe("4")
    expect(screen.getByRole("button", { name: "2 seguidas" }).getAttribute("aria-pressed")).toBe("true")

    type("Quantos jogam na linha por time?", "12")
    click("Continuar")

    expect(alerts()).toEqual(["Entre 3 e 11."])
    expect(document.activeElement).toBe(field("Quantos jogam na linha por time?"))
  })

  test("start the court with the default vests", async () => {
    const { api } = await openFlow()
    await goToCourt()
    for (const vest of ["Amarelo", "Vermelho", "Preto"]) expect(screen.getByText(vest)).toBeDefined()

    click("Criar grupo")

    expect(alerts()).toEqual(["Dá um nome para a quadra."])
    expect(document.activeElement).toBe(field("Nome da quadra"))
    expect(creations(api)).toEqual([])
  })
})

describe("going back", () => {
  test("by the header keeps every answer", async () => {
    await openFlow()
    await goToCourt()
    type("Nome da quadra", "Arena")
    type("Endereço", "Rua Clélia, 93")
    click("Remover Preto")

    click("Voltar")
    await waitForStep(3)
    click("Vencedor fica")
    click("Voltar")
    await waitForStep(2)
    expect(screen.getByRole("radio", { name: "Um por time" }).getAttribute("aria-checked")).toBe("true")
    click("Voltar")
    await waitForStep(1)
    expect(field(GROUP_NAME).value).toBe("Racha da firma")

    await next(2)
    await next(3)
    expect(screen.getByRole("button", { name: "Vencedor fica" }).getAttribute("aria-pressed")).toBe("true")
    await next(4)
    expect([field("Nome da quadra").value, field("Endereço").value]).toEqual(["Arena", "Rua Clélia, 93"])
    expect(screen.queryByText("Preto")).toBeNull()
  })

  test("and forward by the browser keeps them too", async () => {
    await openFlow()
    await goToFormat()

    await browserGo(-2, 1)
    expect(field(GROUP_NAME).value).toBe("Racha da firma")
    await browserGo(2, 3)
    expect(field("Quantos jogam na linha por time?").value).toBe("4")
  })

  test("forward does not pass a step that lost its answer", async () => {
    await openFlow()
    await goToFormat()
    await browserGo(-2, 1)
    type(GROUP_NAME, "")

    window.history.go(2)

    await waitFor(() => expect(window.location.search).toBe("?step=3"))
    await waitFor(() => expect(window.location.search).toBe(""))
    expect(field(GROUP_NAME).value).toBe("")
  })

  test("leaves the flow from the first step", async () => {
    await openFlow()

    click("Voltar")

    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/")
  })
})

describe("the address", () => {
  test.each(["?step=3", "?step=9", "?step=abc", "?step="])("%s, without the answers, goes to the first step", async (query) => {
    await openFlow({ address: `/new-group${query}` })

    await waitFor(() => expect(window.location.search).toBe("?step=1"))
    expect(alerts()).toEqual([])
    await goToGoalkeeper()
    expect(window.location.search).toBe("?step=2")
  })
})

describe("the focus", () => {
  test("goes to the title of each step, with where it is in the flow", async () => {
    await openFlow()
    await goToGoalkeeper()
    const title = screen.getByRole("heading", { level: 2, name: /^Passo 2 de 4: ?Como funciona o gol no seu racha\?$/ })
    expect(document.activeElement).toBe(title)

    click("Voltar")
    await waitForStep(1)
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Novo grupo" }))
  })
})

test("a double tap moves a single step", async () => {
  const { api } = await openFlow()
  type(GROUP_NAME, "Racha da firma")

  click("Continuar")
  click("Pular")
  click("Continuar")

  expect(window.location.search).toBe("?step=2")
  expect(alerts()).toEqual([])
  expect(creations(api)).toEqual([])
})

test("a held Enter moves a single step", async () => {
  await openFlow()
  type(GROUP_NAME, "Racha da firma")
  const before = window.history.length
  const form = field(GROUP_NAME).closest("form")
  if (!form) throw new Error("There is no form")

  fireEvent.submit(form)
  fireEvent.submit(form)

  expect(window.location.search).toBe("?step=2")
  expect(window.history.length).toBe(before + 1)
})

test("waits for the account, and offers to read it again when it fails", async () => {
  const { api } = renderFlow({
    handlers: { "GET /me": () => refusal(400, "bad_request", "O pedido veio com dados inválidos.") },
  })
  expect(screen.getByRole("status", { name: "Carregando" })).toBeDefined()

  await screen.findByText("Sem conexão. Tenta de novo em instantes.")
  api.handlers["GET /me"] = () => Response.json(NAMELESS)
  click("Tentar de novo")

  expect(await screen.findByRole("textbox", { name: PERSON_NAME })).toBeDefined()
})
