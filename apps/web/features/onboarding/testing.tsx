import type { ReactNode } from "react"
import { groupSummarySchema, type CreateGroupRequest, type GroupLimit } from "@meujogo/shared"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { expect, vi } from "vitest"
import { ACCESS_QUERY_KEY } from "../../lib/query-client"
import { useAccess } from "../access/access-query"
import { renderSignedIn } from "../group-shell/testing"
import { stubApi } from "../players/test-support"
import { NewGroupScreen } from "./new-group-screen"

export const EMAIL = "rodrigo@email.com"
export const GROUP = groupSummarySchema.parse({
  id: "7e1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b",
  slug: "racha-da-firma",
  name: "Racha da firma",
  role: "owner",
  emblemUrl: null,
  accentColor: null,
})
export const FIRST_PLAYERS = `/g/${GROUP.slug}/manage/players/new?batch`

const ME = {
  id: "u1",
  name: "Rodrigo Ferraz" as string | null,
  email: EMAIL,
  image: null,
  platformRole: "user",
  twoFactorEnabled: false,
}
export const NAMELESS = { ...ME, name: null }

export const LIMIT = "GET /me/group-limit"
export const limited = (limit: Partial<GroupLimit>) =>
  Response.json({ canCreate: false, onWaitlist: false, ...limit } satisfies GroupLimit)

type Handlers = Parameters<typeof stubApi>[0]

let visits = 0

/** Opens the flow at the address, coming from another screen. */
export function renderFlow({ address = "/new-group", me = ME, handlers = {} as Handlers } = {}) {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  vi.stubGlobal("scrollTo", vi.fn())
  visits += 1
  window.history.pushState(null, "", `/came-from?visit=${String(visits)}`)
  const enter = () => window.history.pushState(null, "", address)
  enter()
  const api = stubApi({
    "GET /me": () => Response.json(me),
    [LIMIT]: () => limited({ canCreate: true }),
    "GET /groups": () => Response.json({ groups: [GROUP] }),
    "PATCH /me": ({ body }) => Response.json({ ...me, ...(body as object) }),
    "POST /groups": () => Response.json(GROUP, { status: 201 }),
    ...handlers,
  })
  const app = (screenOfFlow: ReactNode) => (
    <>
      <AccessReader />
      {screenOfFlow}
      <Toaster />
    </>
  )
  const { queryClient, unmount, rerender } = renderSignedIn(app(<NewGroupScreen />))
  return {
    api,
    queryClient,
    unmount,
    slugs: () =>
      queryClient.getQueryData<{ groups: { slug: string }[] }>(ACCESS_QUERY_KEY)?.groups.map(({ slug }) => slug),
    /** To another screen of the app, which stays open. */
    leave: () => rerender(app(null)),
    reopen: async (isOpen: () => Promise<unknown> = findFirstStep) => {
      enter()
      rerender(app(<NewGroupScreen />))
      await isOpen()
      pause()
    },
  }
}

const findFirstStep = () => screen.findByRole("textbox", { name: "Como se chama o grupo?" })

/** The gate of the app keeps the access in use on every screen. */
function AccessReader() {
  useAccess()
  return null
}

export async function openFlow(options?: Parameters<typeof renderFlow>[0]) {
  const flow = renderFlow(options)
  await findFirstStep()
  return flow
}

/** What the API was asked to create, in order. */
export function creations(api: ReturnType<typeof stubApi>): CreateGroupRequest[] {
  return api
    .writes()
    .filter(({ route }) => route === "POST /groups")
    .map(({ body }) => body as CreateGroupRequest)
}

/** The buttons ignore a tap that comes right after a change of step. */
export function pause() {
  vi.setSystemTime(Date.now() + 1000)
}

/** Time enough for a request that should not have been sent to show up. */
export async function quiet() {
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
}

export const field = (name: string) => screen.getByRole<HTMLInputElement>("textbox", { name })
export const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
export const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
export const choose = (name: string) => fireEvent.click(screen.getByRole("radio", { name }))
export const alerts = () => screen.queryAllByRole("alert").map((alert) => alert.textContent)

export async function waitForStep(step: number) {
  await waitFor(() => {
    screen.getByText(`Passo ${String(step)} de 4`, { selector: "header p" })
    expect(new URLSearchParams(window.location.search).get("step") ?? "1").toBe(String(step))
  })
  pause()
}

export async function next(step: number) {
  click("Continuar")
  await waitForStep(step)
}

export async function browserGo(delta: number, step: number) {
  act(() => window.history.go(delta))
  await waitForStep(step)
}

export async function goToGoalkeeper() {
  type("Como se chama o grupo?", "Racha da firma")
  await next(2)
}

export async function goToFormat() {
  await goToGoalkeeper()
  choose("Um por time")
  await next(3)
}

export async function goToCourt() {
  await goToFormat()
  await next(4)
}
