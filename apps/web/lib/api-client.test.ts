// jsdom exposes no ReadableStream inside a VM context, and nothing here needs a DOM.
// @vitest-environment node

import { groupListSchema, playerPhotoSchema } from "@meujogo/shared"
import { afterEach, describe, expect, test, vi } from "vitest"
import {
  apiDelete,
  ApiError,
  apiFetch,
  apiGet,
  apiPost,
  ApiTimeoutError,
  apiUpload,
  apiWrite,
  errorText,
  fieldErrorsOf,
  NetworkError,
} from "./api-client"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function stubFetch(respond: (url: string, init?: RequestInit) => Promise<Response>) {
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

test("carries the first error of each field, by its path", async () => {
  const fields = { name: ["Dá um nome.", "Curto demais."], "vestSet.1.hex": ["Escolha uma cor válida."], odd: "x", none: [] }
  stubFetch(async () => Response.json({ code: "validation_failed", message: "Confira.", details: { fields } }, { status: 400 }))

  const error = await apiGet("/groups", groupListSchema).catch((reason: unknown) => reason)

  expect(error).toMatchObject({ status: 400, details: { fields } })
  expect(fieldErrorsOf(error)).toEqual({ name: "Dá um nome.", "vestSet.1.hex": "Escolha uma cor válida." })
})

test.each([new ApiError(400), new ApiError(400, "x", "y", { fields: null }), new NetworkError(), null])(
  "finds no field in an error without them",
  (error) => {
    expect(fieldErrorsOf(error)).toEqual({})
  }
)

test.each([
  ["the words of the API", new ApiError(401, "unauthenticated", "Entre para continuar."), "Entre para continuar."],
  [
    "that the session is over, without words for it",
    new ApiError(401, "unauthenticated"),
    "Sua sessão acabou. Entre em outra aba e volte aqui para tentar de novo.",
  ],
  ["that there is no connection", new NetworkError(), "Sem conexão. Tenta de novo em instantes."],
  ["the same when something before the API refuses", new ApiError(502), "Sem conexão. Tenta de novo em instantes."],
])("the text of an error tells %s", (_, error, text) => {
  expect(errorText(error)).toBe(text)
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

  test("deletes and reads the answer, when the API gives one", async () => {
    const fetch = stubFetch(async () => Response.json(answer))

    await expect(apiWrite("DELETE", "/groups/racha/players/1/photo", playerPhotoSchema)).resolves.toEqual(answer)

    expect(fetch.mock.calls[0][1]).toMatchObject({ method: "DELETE", credentials: "include" })
    expect(fetch.mock.calls[0][1]).not.toHaveProperty("body")
  })

  test("sends no body and no content type when there is nothing to send", async () => {
    const fetch = stubFetch(async () => Response.json(answer))

    await apiWrite("POST", "/groups/racha/players/1/deactivate", playerPhotoSchema)

    expect(fetch.mock.calls[0][1]?.body).toBeUndefined()
    expect(new Headers(fetch.mock.calls[0][1]?.headers).has("content-type")).toBe(false)
  })

  test("posts without reading the empty answer", async () => {
    const fetch = stubFetch(async () => new Response(null, { status: 204 }))

    await expect(apiPost("/groups/racha/rules/seen", { version: 3 })).resolves.toBeUndefined()

    const [, init] = fetch.mock.calls[0]
    expect(init).toMatchObject({ method: "POST", body: '{"version":3}', headers: { "content-type": "application/json" } })
  })

  test("posts without a body when there is nothing to send", async () => {
    const fetch = stubFetch(async () => new Response(null, { status: 204 }))

    await apiPost("/pro-waitlist")

    const [, init] = fetch.mock.calls[0]
    expect(init).toMatchObject({ method: "POST" })
    expect(init).not.toHaveProperty("body")
    expect(init).not.toHaveProperty("headers")
  })

  test("deletes without reading the empty answer", async () => {
    const fetch = stubFetch(async () => new Response(null, { status: 204 }))

    await expect(apiDelete("/groups/racha/players/1")).resolves.toBeUndefined()

    expect(fetch.mock.calls[0][1]?.method).toBe("DELETE")
    expect(fetch.mock.calls[0][1]).not.toHaveProperty("body")
  })

  test("deletes with a body when there is one", async () => {
    const fetch = stubFetch(async () => new Response(null, { status: 204 }))

    await apiDelete("/me", { accountId: "u1" })

    expect(fetch.mock.calls[0][1]).toMatchObject({
      method: "DELETE",
      body: '{"accountId":"u1"}',
      headers: { "content-type": "application/json" },
    })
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

  test("gives an upload 60 seconds, and an ordinary write 15", async () => {
    vi.useFakeTimers()
    stubFetch((_, init) => rejectOnAbort(init))
    const wrote = vi.fn()
    const uploaded = vi.fn()
    apiWrite("POST", "/groups/racha/players", playerPhotoSchema, {}).catch(wrote)
    apiUpload("/groups/racha/players/1/photo", new File([], "a.png"), playerPhotoSchema).catch(uploaded)

    await vi.advanceTimersByTimeAsync(15_000)
    expect(wrote).toHaveBeenCalledWith(expect.any(ApiTimeoutError))
    await vi.advanceTimersByTimeAsync(44_999)
    expect(uploaded).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(uploaded).toHaveBeenCalledWith(expect.any(ApiTimeoutError))
  })

  test("throws NetworkError when the time runs out", async () => {
    stubFetch(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError")
    })

    await expect(apiDelete("/groups/racha/players/1")).rejects.toBeInstanceOf(NetworkError)
  })
})

describe("without an answer", () => {
  const failureOf = (call: Promise<unknown>) => call.catch((reason: unknown) => reason)

  test("gives up after 15 seconds, as a network failure", async () => {
    vi.useFakeTimers()
    stubFetch((_, init) => rejectOnAbort(init))
    const settled = vi.fn()
    const failure = failureOf(apiGet("/groups", groupListSchema))
    void failure.then(settled)

    await vi.advanceTimersByTimeAsync(14_999)
    expect(settled).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)

    expect(await failure).toBeInstanceOf(ApiTimeoutError)
    expect(await failure).toBeInstanceOf(NetworkError)
  })

  test("also gives up when the answer starts and its body never ends", async () => {
    vi.useFakeTimers()
    stubFetch(async (_, init) => {
      const body = new ReadableStream({
        start: (stream) => init?.signal?.addEventListener("abort", () => stream.error(init.signal?.reason)),
      })
      return new Response(body)
    })
    const failure = failureOf(apiGet("/groups", groupListSchema))

    await vi.advanceTimersByTimeAsync(15_000)

    expect(await failure).toBeInstanceOf(ApiTimeoutError)
  })

  test("still lets the caller cancel before the limit", async () => {
    stubFetch((_, init) => rejectOnAbort(init))
    const caller = new AbortController()
    const failure = failureOf(apiFetch("http://localhost:5000/groups", { signal: caller.signal }))

    caller.abort()

    expect(await failure).toMatchObject({ name: "AbortError" })
  })

  test("does not wait for the limit when the caller had already canceled", async () => {
    const fetch = stubFetch(async () => Response.json({}))

    await apiFetch("http://localhost:5000/groups", { signal: AbortSignal.abort() })

    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })
})

function rejectOnAbort(init?: RequestInit): Promise<Response> {
  return new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error))
  })
}
