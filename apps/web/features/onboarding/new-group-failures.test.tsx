import { expectChangeNotice, OTHER_SESSION } from "../access/test-support"
import { cleanup, screen, waitFor, within } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { refusal } from "../players/test-support"
import { router } from "./navigation-testing"
import {
  alerts,
  click,
  creations,
  EMAIL,
  field,
  FIRST_PLAYERS,
  goToCourt,
  goToGoalkeeper,
  GROUP,
  NAMELESS,
  next,
  openFlow,
  type,
  waitForStep,
} from "./testing"

const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: session }))

const created = () => Response.json(GROUP, { status: 201 })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  session.getSession.mockResolvedValue({ data: { user: { id: "u1", name: "Rodrigo Ferraz", email: EMAIL } }, error: null })
})

afterEach(() => {
  toast.dismiss()
  cleanup()
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const leaves = () => waitFor(() => expect(router.replace).toHaveBeenCalledExactlyOnceWith(FIRST_PLAYERS))

function invalid(fields: Record<string, string[]>, code = "validation_failed") {
  return Response.json({ code, message: "Confira os dados.", details: { fields } }, { status: 400 })
}

test("shows the words of the API, keeps the answers and tries again", async () => {
  const { api } = await openFlow({
    handlers: { "POST /groups": () => refusal(500, "internal_error", "Algo deu errado do nosso lado.") },
  })
  await goToCourt()
  type("Nome da quadra", "Arena")
  click("Criar grupo")

  await screen.findByText("Algo deu errado do nosso lado.")
  expect(field("Nome da quadra").value).toBe("Arena")
  expect(router.replace).not.toHaveBeenCalled()
  api.handlers["POST /groups"] = created
  click("Tentar de novo")

  await leaves()
  expect(creations(api)).toHaveLength(2)
})

test("each flow has a request of its own", async () => {
  const requestIds: unknown[] = []
  for (let flow = 0; flow < 2; flow += 1) {
    const { api, unmount } = await openFlow()
    await goToGoalkeeper()
    click("Pular")
    await waitFor(() => expect(creations(api)).toHaveLength(1))
    requestIds.push(creations(api)[0]?.requestId)
    unmount()
  }
  expect(new Set(requestIds).size).toBe(2)
})

test("changing an answer takes the notice away, with its old answers", async () => {
  await openFlow({ handlers: { "POST /groups": () => refusal(500, "internal_error", "Algo deu errado do nosso lado.") } })
  await goToCourt()
  type("Nome da quadra", "Arena")
  click("Criar grupo")
  await screen.findByText("Algo deu errado do nosso lado.")

  type("Nome da quadra", "Arena Pompeia")

  await waitFor(() => expect(screen.queryByText("Algo deu errado do nosso lado.")).toBeNull())
})

describe("an error of a field", () => {
  test("of the court shows in it, with the missing vests in the editor", async () => {
    const lacking = "Faltam cores: o grupo joga com até 3 times."
    await openFlow({
      handlers: { "POST /groups": () => invalid({ "venue.vestSet": [lacking] }, "not_enough_default_vests") },
    })
    await goToCourt()
    type("Nome da quadra", "Arena")
    click("Remover Preto")
    click("Criar grupo")

    const alert = await screen.findByText(lacking)
    const editor = screen.getByRole("group", { name: "Coletes" })
    expect(editor.contains(alert)).toBe(true)
    expect(document.activeElement).toBe(editor)
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull()
  })

  test("of the missing vests goes away when the vests change", async () => {
    const lacking = "Faltam cores: o grupo joga com até 3 times."
    await openFlow({ handlers: { "POST /groups": () => invalid({ "venue.vestSet": [lacking] }) } })
    await goToCourt()
    type("Nome da quadra", "Arena")
    click("Criar grupo")
    await screen.findByText(lacking)

    click("Passar Amarelo para extras")

    expect(screen.queryByText(lacking)).toBeNull()
  })

  test("of a color shows in its row", async () => {
    await openFlow({ handlers: { "POST /groups": () => invalid({ "venue.vestSet.1.name": ["Cor repetida."] }) } })
    await goToCourt()
    type("Nome da quadra", "Arena")
    click("Criar grupo")

    expect((await screen.findByText("Cor repetida.")).closest("li")?.textContent).toContain("Vermelho")
  })

  test("of another step goes to it", async () => {
    await openFlow({ handlers: { "POST /groups": () => invalid({ name: ["Esse nome não dá."] }) } })
    await goToCourt()
    type("Nome da quadra", "Arena")
    click("Criar grupo")

    await waitForStep(1)
    expect(window.location.search).toBe("")
    expect(alerts()).toEqual(["Esse nome não dá."])
    expect(document.activeElement).toBe(field("Como se chama o grupo?"))
  })

  test("of the name of the person is not shown in the name of the group", async () => {
    await openFlow({ me: NAMELESS, handlers: { "PATCH /me": () => invalid({ name: ["Esse nome não dá."] }) } })
    type("Como te chamam?", "Digão")
    await goToGoalkeeper()
    click("Pular")

    await waitForStep(1)
    expect(document.activeElement).toBe(field("Como te chamam?"))
    expect(alerts()).toEqual(["Esse nome não dá."])
  })
})

describe("the name of the person", () => {
  async function failOnlyTheGroup() {
    const flow = await openFlow({
      me: NAMELESS,
      handlers: { "POST /groups": () => refusal(500, "internal_error", "Algo deu errado do nosso lado.") },
    })
    type("Como te chamam?", "Digão")
    await goToGoalkeeper()
    click("Pular")
    await screen.findByText("Algo deu errado do nosso lado.")
    return flow
  }

  test("stays asked and answered when only the group failed", async () => {
    await failOnlyTheGroup()

    click("Voltar")
    await waitForStep(1)

    expect(field("Como te chamam?").value).toBe("Digão")
  })

  test("does not stop a new try when only the group failed", async () => {
    const { api } = await failOnlyTheGroup()
    api.handlers["POST /groups"] = created

    click("Tentar de novo")

    await leaves()
  })

  async function beFoundNameless() {
    const flow = await openFlow({
      handlers: {
        "POST /groups": () => refusal(409, "account_name_required", "Antes de criar o grupo, diga como te chamam."),
      },
    })
    await goToGoalkeeper()
    click("Pular")

    await waitForStep(1)
    return flow
  }

  test("is asked when the API finds the account without one", async () => {
    await beFoundNameless()

    expect(alerts()).toEqual(["Escreva como te chamam."])
    expect(document.activeElement).toBe(field("Como te chamam?"))
  })

  test("asked by the API is written before the new try", async () => {
    const { api } = await beFoundNameless()

    type("Como te chamam?", "Digão")
    api.handlers["POST /groups"] = created
    await next(2)
    click("Pular")
    await leaves()
    expect(api.writes().slice(-2)).toMatchObject([{ route: "PATCH /me" }, { route: "POST /groups" }])
  })
})

describe("the session", () => {
  test("of another account writes nothing", async () => {
    session.getSession.mockResolvedValue({ data: { user: { id: "u2", name: "Bia", email: "bia@email.com" } }, error: null })
    const { api, queryClient } = await openFlow({ me: NAMELESS })
    type("Como te chamam?", "Digão")
    await goToGoalkeeper()

    click("Pular")

    await waitFor(() =>
      expect(queryClient.getQueryData(ACCESS_QUERY_KEY)).toMatchObject({ account: { email: "bia@email.com" } })
    )
    await expectChangeNotice("O grupo não foi criado.")
    expect(api.writes()).toEqual([])
    expect(router.replace).not.toHaveBeenCalled()
  })

  const over = { data: null, error: null }

  /** The session changes while the name of the person is written. */
  async function renameThen(next: unknown) {
    const flow = await openFlow({ me: NAMELESS })
    const works = flow.api.handlers["PATCH /me"]!
    flow.api.handlers["PATCH /me"] = (call) => {
      session.getSession.mockResolvedValue(next)
      return works(call)
    }
    type("Como te chamam?", "Digão")
    await goToGoalkeeper()
    click("Pular")
    return flow.api
  }

  test("that changes hands after the name creates no group", async () => {
    const api = await renameThen(OTHER_SESSION)

    await expectChangeNotice("O grupo não foi criado.")
    expect(api.writes().map(({ route }) => route)).toEqual(["PATCH /me"])
  })

  test("that ends after the name is not another account", async () => {
    const api = await renameThen(over)

    expect(await screen.findByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(screen.queryByText(/Outra conta/)).toBeNull()
    expect(api.writes().map(({ route }) => route)).toEqual(["PATCH /me"])
  })

  async function loseTheAnswer() {
    const { api } = await openFlow({
      me: NAMELESS,
      handlers: {
        "POST /groups": () => Promise.reject(new TypeError("Failed to fetch")),
        "GET /groups": () => Response.json({ groups: [] }),
      },
    })
    type("Como te chamam?", "Digão")
    await goToGoalkeeper()
    click("Pular")
    await screen.findByRole("button", { name: "Tentar de novo" })
    return { api, sent: api.writes().length }
  }

  /** The answer of a first try is lost, and the session changes while the next one looks for the group. */
  async function lookThen(next: unknown) {
    const { api, sent } = await loseTheAnswer()
    api.handlers["GET /groups"] = () => {
      session.getSession.mockResolvedValue(next)
      return Response.json({ groups: [] })
    }
    click("Tentar de novo")
    return { api, sent }
  }

  test("that changes hands while the group is looked for writes neither the name nor the group", async () => {
    const { api, sent } = await lookThen(OTHER_SESSION)

    // The notice of the first try takes a moment to go away.
    await waitFor(() => expect(screen.queryByText(/Sem conexão/)).toBeNull())
    await expectChangeNotice()
    expect(api.writes()).toHaveLength(sent)
  })

  test("that changes hands after a lost answer does not say that there is no group", async () => {
    const { api, sent } = await loseTheAnswer()
    session.getSession.mockResolvedValue(OTHER_SESSION)
    click("Tentar de novo")

    await waitFor(() => expect(screen.queryByText(/Sem conexão/)).toBeNull())
    await expectChangeNotice()
    expect(api.writes()).toHaveLength(sent)
  })

  test("that ends while the group is looked for is not another account", async () => {
    const { api, sent } = await lookThen(over)

    expect(await screen.findByRole("link", { name: "Entrar em outra aba" })).toBeDefined()
    expect(screen.queryByText(/Outra conta/)).toBeNull()
    expect(api.writes()).toHaveLength(sent)
  })

  test("that is over keeps the answers, with the sign-in in another tab", async () => {
    session.getSession.mockResolvedValue({ data: null, error: null })
    const { api, queryClient } = await openFlow()
    await goToCourt()
    type("Nome da quadra", "Arena")
    click("Criar grupo")

    const link = await screen.findByRole("link", { name: "Entrar em outra aba" })
    expect(link.getAttribute("target")).toBe("_blank")
    expect(alerts()).toEqual(["Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo."])
    expect(field("Nome da quadra").value).toBe("Arena")
    // Reading it again would take the person to the sign-in, and the answers with it.
    expect(queryClient.getQueryState(ACCESS_QUERY_KEY)?.isInvalidated).toBe(false)
    expect(api.writes()).toEqual([])
  })

  test("that came back creates the group", async () => {
    session.getSession.mockResolvedValueOnce({ data: null, error: null })
    await openFlow()
    await goToGoalkeeper()
    click("Pular")
    await screen.findByRole("link", { name: "Entrar em outra aba" })

    click("Pular")

    await leaves()
  })
})

test("a notice does not outlive the flow", async () => {
  const { unmount } = await openFlow({ handlers: { "POST /groups": () => refusal(500, "internal_error", "Algo deu errado.") } })
  await goToGoalkeeper()
  click("Pular")
  await screen.findByText("Algo deu errado.")
  expect(within(document.body).getByRole("button", { name: "Tentar de novo" })).toBeDefined()

  unmount()

  expect(toast.getToasts()).toEqual([])
})
