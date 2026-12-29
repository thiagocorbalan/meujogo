import { expect, test } from "vitest"
import nextConfig from "./next.config"

test.each(["/invite/:path*", "/sign-in/:path*"])("%s is not indexed, stored on the way or sent to other sites", async (source) => {
  const rules = (await nextConfig.headers?.()) ?? []
  const headers = Object.fromEntries((rules.find((rule) => rule.source === source)?.headers ?? []).map(({ key, value }) => [key, value]))

  expect(headers).toEqual({
    "Referrer-Policy": "same-origin",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "private, no-store",
  })
})
