import { QueryClient } from "@tanstack/react-query"
import { afterEach, expect, test, vi } from "vitest"
import { AnswerLost, GatewayUnavailable, SignInRequired } from "../application/match-gateway"
import { matchGateway } from "./match-queries"

const auth = vi.hoisted(() => ({ getSession: vi.fn() }))
vi.mock("../../../lib/auth-client", () => ({ authClient: auth }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

/** What sending says when the account cannot be confirmed right before it. */
async function failureOf(session: unknown) {
  const fetch = vi.fn(async () => new Response(null, { status: 502 }))
  vi.stubGlobal("fetch", fetch)
  auth.getSession.mockResolvedValue(session)
  const gateway = matchGateway(new QueryClient(), { slug: "racha", sessionId: "s1", matchId: "m1" }, "rodrigo@email.com")
  const error: unknown = await gateway.send({ type: "finish" }).catch((reason: unknown) => reason)
  expect(fetch).not.toHaveBeenCalled()
  return error
}

test.each([
  ["over", { data: null, error: null }],
  ["refused", { data: null, error: { status: 401 } }],
  ["of another account", { data: { user: { email: "marta@email.com" } }, error: null }],
])("with the session %s, asks for the sign-in and sends nothing", async (_, session) => {
  expect(await failureOf(session)).toBeInstanceOf(SignInRequired)
})

test("when the session cannot be read, is unavailable and sends nothing", async () => {
  const error = await failureOf({ data: null, error: { status: 500 } })

  expect(error).toBeInstanceOf(GatewayUnavailable)
  expect(error).not.toBeInstanceOf(AnswerLost)
})
