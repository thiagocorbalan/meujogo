import { SENDER_ACCOUNT_HEADER, type GroupRole, type PlayerWithAttributes } from "@meujogo/shared"
import { Toaster } from "@meujogo/ui/components/ui/sonner"
import type { ReactNode } from "react"
import { vi } from "vitest"
import { GroupShell } from "../group-shell/group-shell"
import { groupDetail, OfAccount, RACHA, renderSignedIn } from "../group-shell/testing"
import { FakeEventSource } from "../live/test-support"

export const SLUG = RACHA
export const PLAYERS_PATH = `/groups/${SLUG}/players`

interface Call {
  route: string
  body: unknown
  /** The account that the write names, when it names one. */
  sender?: string
}

/** What the API only takes with the account that asked. */
const NAMES_SENDER = /^[A-Z]+ .*\/(matches\/[\w-]+\/(?!queue-team|rotation).+|goalkeeper-changes)$/
/** Of the writes that name an account, once another one is signed in. */
export const REFUSED_SENDER = "writes of another account"

type Handler = (call: Call) => Response | Promise<Response>

/** Stands in for the API: one handler per "METHOD /path", and every call is recorded, except those of the shell. */
export function stubApi(handlers: Record<string, Handler>) {
  const calls: Call[] = []
  FakeEventSource.opened = []
  vi.stubGlobal("EventSource", FakeEventSource)
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body
    const sender = new Headers(init?.headers).get(SENDER_ACCOUNT_HEADER)
    const call: Call = { route: `${init?.method ?? "GET"} ${new URL(url).pathname}`, body, ...(sender === null ? {} : { sender }) }
    if (call.route === `GET /groups/${SLUG}`) return Response.json(groupDetail(SLUG, "Temporada 2026"))
    calls.push(call)
    if (sender === null && !call.route.startsWith("GET ") && NAMES_SENDER.test(call.route)) {
      return refusal(400, "validation_failed", "Dados inválidos.")
    }
    const handler = (sender !== null && handlers[REFUSED_SENDER]) || handlers[call.route]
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

export function renderInGroup(page: ReactNode, role: GroupRole, options: { retryDelay?: number } = {}) {
  // Sonner reads the system theme.
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as never
  const { queryClient } = renderSignedIn(
    <>
      <OfAccount>
        <GroupShell>{page}</GroupShell>
      </OfAccount>
      <Toaster />
    </>,
    { role, ...options }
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
    isRemoved: false,
    skill: "medium",
    fieldPosition: "midfield",
    pace: "medium",
    attributesRatedAt: null,
    ...fields,
  }
}
