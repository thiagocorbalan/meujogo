import { cleanup, screen, waitFor } from "@testing-library/react"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { router } from "./navigation-testing"
import { refusal } from "../players/test-support"
import {
  browserGo,
  click,
  creations,
  EMAIL,
  FIRST_PLAYERS,
  goToFormat,
  goToGoalkeeper,
  GROUP,
  next,
  openFlow,
  type,
  waitForStep,
} from "./testing"

const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: session }))

const OFFLINE = "Sem conexão. Tenta de novo em instantes."
const SKIPPED = "Criamos com o padrão. Você ajusta tudo em Configuração."
const ALREADY = "Racha da firma já tinha sido criado, com as respostas de antes. Você ajusta tudo em Configuração."
const lose = () => Promise.reject(new TypeError("Failed to fetch"))

type Flow = Awaited<ReturnType<typeof openFlow>>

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
const createdIn = (api: Flow["api"]) => ({ ...GROUP, id: creations(api)[0]?.requestId ?? "" })
const requestIds = (api: Flow["api"]) => creations(api).map(({ requestId }) => requestId)

/** From now on the list brings the group of the lost answer. */
function arrive({ api }: Flow) {
  const group = createdIn(api)
  api.handlers["GET /groups"] = () => Response.json({ groups: [group] })
}

/** Skips at the second step and loses the answer; the list still does not bring the group, or fails. */
async function loseTheAnswer(readList: () => Response | Promise<Response> = () => Response.json({ groups: [] })) {
  const flow = await openFlow({ handlers: { "POST /groups": lose, "GET /groups": readList } })
  await goToGoalkeeper()
  click("Pular")
  await screen.findByText(OFFLINE)
  await waitFor(() => expect(screen.getByRole("button", { name: "Pular" }).getAttribute("aria-busy")).toBeNull())
  return flow
}

async function renameGroup(name: string) {
  await browserGo(-1, 1)
  type("Como se chama o grupo?", name)
  await next(2)
}

test("goes on at once when the group is already in the list", async () => {
  const flow = await openFlow({ handlers: { "POST /groups": lose } })
  flow.api.handlers["GET /groups"] = () => Response.json({ groups: [createdIn(flow.api)] })
  await goToGoalkeeper()

  click("Pular")

  await leaves()
  expect(await screen.findByText(SKIPPED)).toBeDefined()
  expect(creations(flow.api)).toHaveLength(1)
})

test.each([
  ["when the list did not bring it", undefined],
  ["when the list could not be read", lose],
])("a new try looks for the group before sending it again, %s", async (_, readList) => {
  const flow = await loseTheAnswer(readList)
  arrive(flow)

  click("Tentar de novo")

  await leaves()
  expect(await screen.findByText(SKIPPED)).toBeDefined()
  expect(creations(flow.api)).toHaveLength(1)
})

test("a new try sends nothing while the list cannot be read", async () => {
  const { api } = await loseTheAnswer(lose)
  const reads = api.reads().length

  click("Tentar de novo")

  await waitFor(() => expect(api.reads().length).toBeGreaterThan(reads))
  await screen.findByText(OFFLINE)
  expect(creations(api)).toHaveLength(1)
})

test("a group that never arrived is sent as the same request, by the notice or by the button", async () => {
  const { api } = await loseTheAnswer()
  click("Tentar de novo")
  await waitFor(() => expect(creations(api)).toHaveLength(2))
  await waitFor(() => expect(screen.getByRole("button", { name: "Pular" }).getAttribute("aria-busy")).toBeNull())
  api.handlers["POST /groups"] = () => Response.json(GROUP, { status: 201 })

  click("Pular")

  await leaves()
  expect(requestIds(api)).toHaveLength(3)
  expect(new Set(requestIds(api)).size).toBe(1)
})

describe("with other answers since then", () => {
  test("tells that the group was already created, instead of celebrating a new one", async () => {
    const flow = await loseTheAnswer()
    arrive(flow)
    await renameGroup("Racha de sábado")

    click("Pular")

    await leaves()
    expect(await screen.findByText(ALREADY)).toBeDefined()
    expect(screen.queryByText(SKIPPED)).toBeNull()
    expect(creations(flow.api)).toHaveLength(1)
  })

  test("tells it too when only the API knows of the group", async () => {
    const { api } = await loseTheAnswer()
    api.handlers["POST /groups"] = () => Response.json(createdIn(api), { status: 201 })
    await renameGroup("Racha de sábado")

    click("Pular")

    await leaves()
    expect(await screen.findByText(ALREADY)).toBeDefined()
  })

  test("celebrates when the group is the one of the new answers", async () => {
    const { api } = await loseTheAnswer()
    api.handlers["POST /groups"] = ({ body }) =>
      Response.json({ ...createdIn(api), name: (body as { name: string }).name }, { status: 201 })
    await renameGroup("Racha de sábado")

    click("Pular")

    await leaves()
    expect(await screen.findByText(SKIPPED)).toBeDefined()
  })
})

describe("leaving the flow", () => {
  test("reads the groups of the person again", async () => {
    const flow = await loseTheAnswer()
    arrive(flow)

    flow.leave()

    await waitFor(() => expect(flow.slugs()).toEqual([GROUP.slug]))
  })

  test("before the answer is lost reads them again too", async () => {
    let failRequest: (error: Error) => void = () => {}
    const flow = await openFlow({
      handlers: {
        "POST /groups": () => new Promise((_, reject) => void (failRequest = reject)),
        "GET /groups": () => Response.json({ groups: [] }),
      },
    })
    await goToGoalkeeper()
    click("Pular")
    await waitFor(() => expect(creations(flow.api)).toHaveLength(1))

    flow.leave()
    await waitFor(() => expect(flow.slugs()).toEqual([]))
    arrive(flow)
    failRequest(new TypeError("Failed to fetch"))

    await waitFor(() => expect(flow.slugs()).toEqual([GROUP.slug]))
  })

  test("and opening it again does not make a second group", async () => {
    const flow = await loseTheAnswer(lose)
    flow.leave()
    await flow.reopen()
    arrive(flow)
    type("Como se chama o grupo?", "Racha de sábado")
    await next(2)

    click("Pular")

    await leaves()
    expect(await screen.findByText(ALREADY)).toBeDefined()
    expect(creations(flow.api)).toHaveLength(1)
  })

  test("and opening it again makes another group when the first is in the list", async () => {
    const flow = await loseTheAnswer()
    arrive(flow)
    flow.leave()
    await waitFor(() => expect(flow.slugs()).toEqual([GROUP.slug]))
    flow.api.handlers["POST /groups"] = () => Response.json({ ...GROUP, slug: "outro" }, { status: 201 })
    await flow.reopen()
    await goToGoalkeeper()

    click("Pular")

    await waitFor(() => expect(requestIds(flow.api)).toHaveLength(2))
    expect(new Set(requestIds(flow.api)).size).toBe(2)
  })
})

test("a refusal of the API frees the next flow to make its own request", async () => {
  const flow = await openFlow({
    handlers: { "POST /groups": () => refusal(500, "internal_error", "Algo deu errado do nosso lado.") },
  })
  await goToFormat()
  click("Pular")
  await screen.findByText("Algo deu errado do nosso lado.")
  flow.leave()
  await flow.reopen()
  await goToGoalkeeper()
  await waitForStep(2)

  click("Pular")

  await waitFor(() => expect(requestIds(flow.api)).toHaveLength(2))
  expect(new Set(requestIds(flow.api)).size).toBe(2)
})
