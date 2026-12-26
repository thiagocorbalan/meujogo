import { groupListSchema, playerPhotoSchema } from "@meujogo/shared"
import { afterEach, describe, expect, test, vi } from "vitest"
import { apiDelete, ApiError, apiGet, apiUpload, apiWrite, NetworkError } from "./api-client"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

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

describe("writing", () => {
  const answer = { avatarUrl: "https://api.test/uploads/a.webp" }

  test("sends the body as JSON with the session cookie and returns the validated answer", async () => {
    const fetch = stubFetch(async () => Response.json(answer))

    await expect(apiWrite("PATCH", "/groups/racha/players/1", playerPhotoSchema, { name: "Dudu" })).resolves.toEqual(answer)

    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe("http://localhost:5000/groups/racha/players/1")
    expect(init).toMatchObject({ method: "PATCH", credentials: "include", body: '{"name":"Dudu"}' })
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json")
  })

  test("sends no body and no content type when there is nothing to send", async () => {
    const fetch = stubFetch(async () => Response.json(answer))

    await apiWrite("POST", "/groups/racha/players/1/deactivate", playerPhotoSchema)

    expect(fetch.mock.calls[0][1]?.body).toBeUndefined()
    expect(new Headers(fetch.mock.calls[0][1]?.headers).has("content-type")).toBe(false)
  })

  test("deletes without reading the empty answer", async () => {
    const fetch = stubFetch(async () => new Response(null, { status: 204 }))

    await expect(apiDelete("/groups/racha/players/1")).resolves.toBeUndefined()

    expect(fetch.mock.calls[0][1]?.method).toBe("DELETE")
  })

  test("uploads the file in the `file` field and leaves the content type to the browser", async () => {
    const fetch = stubFetch(async () => Response.json(answer))
    const photo = new File(["foto"], "dudu.jpg", { type: "image/jpeg" })

    await expect(apiUpload("/groups/racha/players/1/photo", photo, playerPhotoSchema)).resolves.toEqual(answer)

    const init = fetch.mock.calls[0][1]
    expect(init?.method).toBe("PUT")
    expect((init?.body as FormData).get("file")).toEqual(photo)
    expect(new Headers(init?.headers).has("content-type")).toBe(false)
  })

  test("throws the code and the message the API refused with", async () => {
    stubFetch(async () => Response.json({ code: "player_has_history", message: "Dá para inativar." }, { status: 409 }))

    await expect(apiDelete("/groups/racha/players/1")).rejects.toMatchObject({ status: 409, code: "player_has_history" })
  })

  test("gives an upload more time than an ordinary write", async () => {
    const limit = vi.spyOn(AbortSignal, "timeout")
    stubFetch(async () => Response.json(answer))

    await apiWrite("POST", "/groups/racha/players", playerPhotoSchema, {})
    await apiUpload("/groups/racha/players/1/photo", new File([], "a.png"), playerPhotoSchema)

    expect(limit.mock.calls).toEqual([[15_000], [60_000]])
  })

  test("throws NetworkError when the time runs out", async () => {
    stubFetch(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError")
    })

    await expect(apiDelete("/groups/racha/players/1")).rejects.toBeInstanceOf(NetworkError)
  })
})
