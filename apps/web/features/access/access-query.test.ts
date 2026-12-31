import { groupListSchema } from "@meujogo/shared"
import { QueryClient } from "@tanstack/react-query"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { ApiError, ApiTimeoutError, mayHaveBeenWritten, NetworkError } from "../../lib/api-client"
import { authClient } from "../../lib/auth-client"
import { accessQuery, confirmAccount } from "./access-query"

vi.mock("../../lib/auth-client", () => ({ authClient: { getSession: vi.fn() } }))

const list = groupListSchema.parse({
  groups: [
    {
      id: "0b8f6a52-6a0e-4c0e-9d53-0d7a3a1f5b11",
      slug: "racha-do-bolinha",
      name: "Racha do Bolinha",
      role: "owner",
      emblemUrl: null,
      accentColor: null,
    },
  ],
})

const getSession = vi.mocked(authClient.getSession) as unknown as ReturnType<typeof vi.fn>
const fetch = vi.fn<() => Promise<Response>>()

function readAccess() {
  return new QueryClient().fetchQuery({ ...accessQuery, retry: false })
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetch)
  getSession.mockResolvedValue({ data: { user: { id: "u1", name: "", email: "rodrigo@email.com" } }, error: null })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe("confirmAccount", () => {
  test.each([
    ["is over", { data: null, error: null }],
    ["is refused", { data: null, error: { status: 401 } }],
    ["cannot be read", { data: null, error: { status: 502 } }],
    ["is of another account", { data: { user: { id: "u2", email: "marta@email.com" } }, error: null }],
    ["is of an account created again with the same e-mail", { data: { user: { id: "u2", email: "rodrigo@email.com" } }, error: null }],
  ])("when the session %s, fails as something that was not sent", async (_, session) => {
    getSession.mockResolvedValue(session)
    const error: unknown = await confirmAccount(new QueryClient(), "u1", null).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect(mayHaveBeenWritten(error as Error)).toBe(false)
  })

  test("takes the session of the same account", async () => {
    await expect(confirmAccount(new QueryClient(), "u1", null)).resolves.toBeUndefined()
  })
})

describe("accessQuery", () => {
  test("is signed out without asking for the groups when there is no session", async () => {
    getSession.mockResolvedValue({ data: null, error: null })

    await expect(readAccess()).resolves.toEqual({ status: "signed_out" })
    expect(fetch).not.toHaveBeenCalled()
  })

  test("is signed in with the account and the validated groups", async () => {
    fetch.mockResolvedValue(Response.json(list))

    await expect(readAccess()).resolves.toEqual({
      status: "signed_in",
      account: { id: "u1", name: "", email: "rodrigo@email.com", image: null },
      groups: list.groups,
    })
  })

  test("is signed out when the groups answer 401", async () => {
    fetch.mockResolvedValue(Response.json({ code: "unauthenticated", message: "Entre." }, { status: 401 }))

    await expect(readAccess()).resolves.toEqual({ status: "signed_out" })
  })

  test("fails when the groups answer 5xx", async () => {
    fetch.mockResolvedValue(Response.json({ code: "internal_error", message: "Algo deu errado." }, { status: 500 }))

    await expect(readAccess()).rejects.toMatchObject({ status: 500 })
  })

  test("fails when the groups come outside the schema", async () => {
    fetch.mockResolvedValue(Response.json({ groups: [{ slug: "racha" }] }))

    await expect(readAccess()).rejects.toBeInstanceOf(Error)
  })

  test("fails when the session answers an error, instead of reading it as signed out", async () => {
    getSession.mockResolvedValue({ data: null, error: { status: 500, code: "internal_error", message: "Algo." } })

    await expect(readAccess()).rejects.toMatchObject({ status: 500, code: "internal_error" })
  })

  test("fails as a network error when the session cannot be reached", async () => {
    getSession.mockRejectedValue(new TypeError("Failed to fetch"))

    await expect(readAccess()).rejects.toBeInstanceOf(NetworkError)
  })

  test("runs without a connection, instead of waiting paused", () => {
    expect(accessQuery.networkMode).toBe("always")
  })

  test("tries once more only for network and 5xx failures", () => {
    const retry = accessQuery.retry as (failures: number, error: Error) => boolean

    expect(retry(0, new NetworkError())).toBe(true)
    expect(retry(0, new ApiError(503))).toBe(true)
    expect(retry(1, new NetworkError())).toBe(false)
    expect(retry(0, new ApiError(429))).toBe(false)
    expect(retry(0, new ApiTimeoutError())).toBe(false)
    expect(retry(0, new Error("outside the schema"))).toBe(false)
  })
})
