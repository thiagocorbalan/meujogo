import { groupListSchema, groupRoleSchema, type GroupRole } from "@meujogo/shared"
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query"
import { render } from "@testing-library/react"
import { Fragment, type ReactNode } from "react"
import { vi } from "vitest"
import { ACCESS_QUERY_KEY, createQueryClient } from "../../lib/query-client"
import { useAccountId } from "../access/access-query"
import { DeviceAccountContext } from "../access/device-account"
import { matchDevice } from "../match/ui/match-device"

const API_URL = "http://localhost:5000"

export const RACHA = "racha-do-bolinha"
export const PELADA = "pelada-de-quinta"
export const ROLES = groupRoleSchema.options

/** What the sign-in service answers for the person of `renderSignedIn`. */
export const SESSION = {
  session: { id: "s1" },
  user: { id: "u1", name: "Rodrigo Ferraz", email: "rodrigo@email.com", image: null },
}

/** Two groups of the same person, with a different role in each. */
export function groupsAs(role: GroupRole) {
  return groupListSchema.parse({
    groups: [
      {
        id: "0b8f6a52-6a0e-4c0e-9d53-0d7a3a1f5b11",
        slug: RACHA,
        name: "Racha do Bolinha",
        role,
        emblemUrl: null,
        accentColor: null,
      },
      {
        id: "5d2c9a34-1f7b-4e58-8a46-7f0e2b9c6d22",
        slug: PELADA,
        name: "Pelada de quinta",
        role: "player",
        emblemUrl: null,
        accentColor: null,
      },
    ],
  }).groups
}

export function groupDetail(slug: string, seasonName: string) {
  const group = groupsAs("owner").find((candidate) => candidate.slug === slug)
  return {
    ...group,
    season: { id: "9c1d2e3f-4a5b-4c6d-8e7f-0a1b2c3d4e5f", name: seasonName, startsOn: "2026-01-06" },
    enabledFlags: [],
  }
}

/** Starts the screens over for another account, as the gate of the app does. */
export function OfAccount({ children }: { children: ReactNode }) {
  return <Fragment key={useAccountId()}>{children}</Fragment>
}

/** What the app gives to every screen. */
export function InApp({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <DeviceAccountContext value={matchDevice}>{children}</DeviceAccountContext>
    </QueryClientProvider>
  )
}

let rendered: QueryClient | undefined

export function renderSignedIn(children: ReactNode, { role = "owner", retryDelay }: { role?: GroupRole; retryDelay?: number } = {}) {
  // What a test before this one left to be sent does not go to the API of this one.
  rendered?.clear()
  const queryClient = createQueryClient()
  rendered = queryClient
  if (retryDelay !== undefined) queryClient.setDefaultOptions({ queries: { retryDelay } })
  queryClient.setQueryData(ACCESS_QUERY_KEY, {
    status: "signed_in",
    account: { id: "u1", name: "Rodrigo Ferraz", email: "rodrigo@email.com", image: null },
    groups: groupsAs(role),
  })
  const inApp = (content: ReactNode) => <InApp client={queryClient}>{content}</InApp>
  const view = render(inApp(children))
  return { ...view, queryClient, rerender: (content: ReactNode) => view.rerender(inApp(content)) }
}

export type StubbedAnswer = () => Response | Promise<Response>

/** Answers by path and query; any other address is a 404 of the API. */
export function stubApi(answers: Record<string, StubbedAnswer>) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const answer = answers[String(input).replace(API_URL, "")]
    return answer ? answer() : apiFailure(404, "not_found", "Não encontramos.")
  })
  vi.stubGlobal("fetch", fetch)
  return fetch
}

export function apiFailure(status: number, code: string, message: string): Response {
  return Response.json({ code, message }, { status })
}
