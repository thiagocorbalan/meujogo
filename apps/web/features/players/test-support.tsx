import { groupListSchema, type GroupRole, type PlayerWithAttributes } from "@meujogo/shared"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { render } from "@testing-library/react"
import type { ReactNode } from "react"
import { vi } from "vitest"

export const SLUG = "racha-do-bolinha"
export const PLAYERS_PATH = `/groups/${SLUG}/players`

interface Call {
  route: string
  body: unknown
}

type Handler = (call: Call) => Response | Promise<Response>

/** Stands in for the API: one handler per "METHOD /path", and every call is recorded. */
export function stubApi(handlers: Record<string, Handler>) {
  const calls: Call[] = []
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body
    const call = { route: `${init?.method ?? "GET"} ${new URL(url).pathname}`, body }
    calls.push(call)
    const handler = handlers[call.route]
    if (!handler) throw new Error(`No handler for ${call.route}`)
    return handler(call)
  })
  return {
    handlers,
    writes: () => calls.filter(({ route }) => !route.startsWith("GET ")),
    reads: () => calls.filter(({ route }) => route.startsWith("GET ")),
  }
}

export function refusal(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status })
}

export function renderInGroup(page: ReactNode, role: GroupRole) {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  const queryClient = new QueryClient()
  const { groups } = groupListSchema.parse({
    groups: [
      {
        id: "0b8f6a52-6a0e-4c0e-9d53-0d7a3a1f5b11",
        slug: SLUG,
        name: "Racha do Bolinha",
        role,
        emblemUrl: null,
        accentColor: null,
      },
    ],
  })
  queryClient.setQueryData(["access"], { status: "signed_in", groups })
  render(
    <QueryClientProvider client={queryClient}>
      {page}
      <Toaster />
    </QueryClientProvider>
  )
  return queryClient
}

let created = 0

export function playerOf(fields: Partial<PlayerWithAttributes>): PlayerWithAttributes {
  created += 1
  return {
    id: `11111111-1111-4111-8111-${String(created).padStart(12, "0")}`,
    name: "Lucas Andrade",
    nickname: null,
    position: "outfield",
    type: "regular",
    status: "active",
    elo: 1200,
    avatarUrl: null,
    hasAccount: false,
    isMe: false,
    skill: "medium",
    fieldPosition: "midfield",
    pace: "medium",
    attributesRatedAt: null,
    ...fields,
  }
}
