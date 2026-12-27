import { afterEach, expect, test, vi } from "vitest"
import { authClient } from "./auth-client"

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

test.each([
  ["the session", () => authClient.getSession()],
  ["the sign-out", () => authClient.signOut()],
  ["the code request", () => authClient.emailOtp.sendVerificationOtp({ email: "rodrigo@email.com", type: "sign-in" })],
])("gives up on %s after 15 seconds without an answer", async (_, call) => {
  vi.useFakeTimers()
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error))
      })
  )
  vi.stubGlobal("fetch", fetch)
  const failed = vi.fn()
  void Promise.resolve(call()).catch(failed)

  await vi.advanceTimersByTimeAsync(14_999)
  expect(failed).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)

  expect(failed).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch.mock.calls[0][1]?.credentials).toBe("include")
})
