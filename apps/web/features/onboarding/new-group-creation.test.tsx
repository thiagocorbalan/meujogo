import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { DEFAULT_VEST_SET } from "@meujogo/shared"
import { toast } from "@meujogo/ui/components/ui/sonner"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { readLastGroup } from "../access/last-group"
import { router } from "./navigation-testing"
import {
  browserGo,
  choose,
  click,
  creations,
  EMAIL,
  FIRST_PLAYERS,
  goToCourt,
  goToFormat,
  goToGoalkeeper,
  GROUP,
  NAMELESS,
  next,
  openFlow,
  quiet,
  type,
  waitForStep,
} from "./testing"

const session = vi.hoisted(() => ({ getSession: vi.fn() }))

vi.mock("next/navigation", async () => (await import("./navigation-testing")).nextNavigation)
vi.mock("../../lib/auth-client", () => ({ authClient: session }))

const CREATED = "Racha da firma criado. Agora, quem joga?"
const SKIPPED = "Criamos com o padrão. Você ajusta tudo em Configuração."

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

test("creates the group with the answers and opens the first players", async () => {
  const { api } = await openFlow()
  await goToFormat()
  type("Quantos jogam na linha por time?", "6")
  click("Vencedor fica")
  await next(4)
  type("Nome da quadra", "Arena Vila Madalena")
  type("Link do mapa (opcional)", "https://maps.app.goo.gl/7kQ2")

  click("Criar grupo")

  await leaves()
  expect(await screen.findByText(CREATED)).toBeDefined()
  expect(api.writes()).toEqual([
    {
      route: "POST /groups",
      body: {
        name: "Racha da firma",
        goalkeeperMode: "per_team",
        fieldPlayersPerTeam: 6,
        rotationMode: "winner_stays",
        venue: {
          name: "Arena Vila Madalena",
          address: null,
          mapsUrl: "https://maps.app.goo.gl/7kQ2",
          vestSet: DEFAULT_VEST_SET,
        },
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
      },
    },
  ])
})

test("RN-230: writes the name of the person before the group", async () => {
  const { api } = await openFlow({ me: NAMELESS })
  type("Como te chamam?", " Digão ")
  await goToGoalkeeper()

  click("Pular")

  await leaves()
  expect(api.writes()).toMatchObject([
    { route: "PATCH /me", body: { name: "Digão" } },
    { route: "POST /groups", body: { name: "Racha da firma" } },
  ])
})

test("shows the group in the list of the person, before and after reading it again", async () => {
  let answer: (response: Response) => void = () => {}
  const { queryClient } = await openFlow({
    handlers: { "GET /groups": () => new Promise((resolve) => void (answer = resolve)) },
  })
  const slugs = () =>
    queryClient.getQueryData<{ groups: { slug: string }[] }>(ACCESS_QUERY_KEY)?.groups.map(({ slug }) => slug)
  await goToGoalkeeper()

  click("Pular")
  await leaves()

  expect(slugs()).toEqual(["racha-do-bolinha", "pelada-de-quinta", GROUP.slug])
  expect(readLastGroup()).toBe(GROUP.id)
  await waitFor(() => expect(queryClient.isFetching({ queryKey: ACCESS_QUERY_KEY })).toBe(1))
  await act(async () => answer(Response.json({ groups: [GROUP] })))
  await waitFor(() => expect(slugs()).toEqual([GROUP.slug]))
})

test("leaves no step in the history, so that going back does not reopen the form", async () => {
  await openFlow()
  await goToCourt()
  type("Nome da quadra", "Arena")
  const addresses: string[] = []
  router.replace.mockImplementation(() => addresses.push(window.location.pathname + window.location.search))

  click("Criar grupo")

  await leaves()
  expect(addresses).toEqual(["/new-group"])
  expect(screen.getByText("Passo 4 de 4", { selector: "header p" })).toBeDefined()
})

test("stays locked until the screen changes", async () => {
  const { api } = await openFlow()
  await goToCourt()
  type("Nome da quadra", "Arena")
  const form = screen.getByRole("textbox", { name: "Nome da quadra" }).closest("form")
  if (!form) throw new Error("There is no form")

  click("Criar grupo")
  fireEvent.submit(form)
  click("Pular")
  await leaves()
  vi.setSystemTime(Date.now() + 5000)
  fireEvent.submit(form)
  click("Pular")
  click("Voltar")
  await quiet()

  expect(creations(api)).toHaveLength(1)
  expect(router.replace).toHaveBeenCalledTimes(1)
})

test("a double tap on Continuar does not skip the rest, though Pular shows up under it", async () => {
  const { api } = await openFlow()
  type("Como se chama o grupo?", "Racha da firma")

  click("Continuar")
  click("Pular")
  await quiet()

  expect(creations(api)).toEqual([])
  expect(window.location.search).toBe("?step=2")
})

test("shows which of the two buttons is working", async () => {
  await openFlow({ handlers: { "POST /groups": () => new Promise(() => {}) } })
  await goToGoalkeeper()

  click("Pular")

  expect(screen.getByRole("button", { name: "Pular" }).getAttribute("aria-busy")).toBe("true")
  expect(screen.getByRole("button", { name: "Continuar" }).getAttribute("aria-busy")).toBeNull()
  expect(screen.getByRole("button", { name: "Continuar" }).hasAttribute("disabled")).toBe(true)
})

test("skipping uses the defaults for the rest, and what was touched in the step does not count", async () => {
  const { api } = await openFlow()
  await goToFormat()
  type("Quantos jogam na linha por time?", "9")

  click("Pular")

  await leaves()
  expect(await screen.findByText(SKIPPED)).toBeDefined()
  expect(creations(api)).toEqual([
    { name: "Racha da firma", goalkeeperMode: "per_team", requestId: expect.any(String) as string },
  ])
})

test("skipping keeps what the step had when it was left", async () => {
  const { api } = await openFlow()
  await goToFormat()
  click("Voltar")
  await waitForStep(2)
  choose("Sem goleiro fixo")

  click("Pular")

  await leaves()
  expect(creations(api)).toMatchObject([{ goalkeeperMode: "per_team" }])
})

test("skipping from an earlier step keeps what the later one had when it was left", async () => {
  const { api } = await openFlow()
  await goToFormat()
  type("Quantos jogam na linha por time?", "7")
  await next(4)
  await browserGo(-1, 3)
  type("Quantos jogam na linha por time?", "9")
  await browserGo(-1, 2)

  click("Pular")

  await leaves()
  expect(creations(api)).toMatchObject([{ fieldPlayersPerTeam: 7 }])
})

test("skipping never sends the court", async () => {
  const { api } = await openFlow()
  await goToCourt()
  type("Nome da quadra", "Arena")

  click("Pular")

  await leaves()
  expect(creations(api)[0]).not.toHaveProperty("venue")
})

test("an answer changed on the way back counts after going forward by the browser", async () => {
  const { api } = await openFlow()
  await goToGoalkeeper()
  await browserGo(-1, 1)
  type("Como se chama o grupo?", "Racha de sábado")
  await browserGo(1, 2)

  click("Pular")

  await leaves()
  expect(creations(api)).toMatchObject([{ name: "Racha de sábado" }])
})
