import { describe, expect, it } from "vitest"
import {
  BetterAuthForgetSession,
  type SignOutApi,
} from "./better-auth-forget-session.js"

describe("BetterAuthForgetSession", () => {
  it("returns every cookie that signing out clears", async () => {
    const cookies = ["session=; Max-Age=0", "session_data=; Max-Age=0"]
    const received: unknown[] = []
    const api: SignOutApi = {
      signOut: async (input) => {
        received.push(input)
        return {
          headers: new Headers(
            cookies.map((cookie): [string, string] => ["set-cookie", cookie])
          ),
        }
      },
    }
    const headers = new Headers({ cookie: "session=abc" })

    await expect(
      new BetterAuthForgetSession(api).execute(headers)
    ).resolves.toEqual(cookies)
    expect(received).toEqual([{ headers, returnHeaders: true }])
  })
})
