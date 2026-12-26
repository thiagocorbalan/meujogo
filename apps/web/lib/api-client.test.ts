import { groupListSchema } from "@meujogo/shared"
import { afterEach, expect, test, vi } from "vitest"
import { ApiError, apiGet, NetworkError } from "./api-client"

afterEach(() => vi.unstubAllGlobals())

function stubFetch(respond: () => Promise<Response>) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(respond)
  vi.stubGlobal("fetch", fetch)
  return fetch
}

test("sends the session cookie to the API and returns the validated body", async () => {
  const fetch = stubFetch(async () => Response.json({ groups: [] }))

  await expect(apiGet("/groups", groupListSchema)).resolves.toEqual({ groups: [] })

  const [url, init] = fetch.mock.calls[0]
  expect(url).toBe("http://localhost:5000/groups")
  expect(init?.credentials).toBe("include")
})

test("throws the code and the message the API answered with", async () => {
  stubFetch(async () => Response.json({ code: "unauthenticated", message: "Entre na sua conta." }, { status: 401 }))

  const error = await apiGet("/groups", groupListSchema).catch((reason: unknown) => reason)

  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 401, code: "unauthenticated", message: "Entre na sua conta." })
})

test("keeps the status when the error body is not in the API format", async () => {
  stubFetch(async () => new Response("<html>Bad gateway</html>", { status: 502 }))

  const error = await apiGet("/groups", groupListSchema).catch((reason: unknown) => reason)

  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 502, code: null, message: "" })
})

test("throws NetworkError when the API cannot be reached", async () => {
  stubFetch(async () => {
    throw new TypeError("Failed to fetch")
  })

  await expect(apiGet("/groups", groupListSchema)).rejects.toBeInstanceOf(NetworkError)
})

test("rejects a body outside the schema as neither an API nor a network error", async () => {
  stubFetch(async () => Response.json({ groups: [{ slug: "racha" }] }))

  const error = await apiGet("/groups", groupListSchema).catch((reason: unknown) => reason)

  expect(error).toBeInstanceOf(Error)
  expect(error).not.toBeInstanceOf(ApiError)
  expect(error).not.toBeInstanceOf(NetworkError)
})
