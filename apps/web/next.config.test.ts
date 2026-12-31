import { expect, test } from "vitest"
import nextConfig from "./next.config"

async function headersOf(source: string) {
  const rules = (await nextConfig.headers?.()) ?? []
  return Object.fromEntries((rules.find((rule) => rule.source === source)?.headers ?? []).map(({ key, value }) => [key, value]))
}

test("no answer has its type guessed by the browser", async () => {
  expect(await headersOf("/:path*")).toEqual({ "X-Content-Type-Options": "nosniff" })
})

test.each(["/invite/:path*", "/sign-in/:path*"])("%s is not indexed, stored on the way or sent to other sites", async (source) => {
  expect(await headersOf(source)).toEqual({
    "Referrer-Policy": "same-origin",
    "X-Robots-Tag": "noindex, nofollow",
    "Cache-Control": "private, no-store",
  })
})

test("the error page that Next builds ahead is not stored on the way, because it goes out with a nonce", async () => {
  expect(await headersOf("/_global-error")).toEqual({ "Cache-Control": "private, no-store" })
})
