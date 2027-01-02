import { afterEach, expect, test, vi } from "vitest"
import nextConfig from "./next.config"

afterEach(() => vi.unstubAllEnvs())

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

test("the worker is never stored on the way, and only reaches this site", async () => {
  expect(await headersOf("/sw.js")).toEqual({
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; connect-src 'self'",
  })
})

test("the page that the worker keeps does not run for who opens its address", async () => {
  expect(await headersOf("/offline/match")).toEqual({
    "Cache-Control": "no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "X-Robots-Tag": "noindex, nofollow",
  })
})

test.each([
  ["production", "on", "on"],
  ["production", undefined, "on"],
  ["production", "", "on"],
  ["production", "off", "off"],
  ["development", "on", "off"],
  ["development", undefined, "off"],
])("in %s with OFFLINE_SHELL=%s, the shell is %s", async (environment, value, expected) => {
  vi.stubEnv("NODE_ENV", environment)
  vi.stubEnv("OFFLINE_SHELL", value)
  vi.resetModules()

  expect((await import("./next.config")).default.env?.OFFLINE_SHELL).toBe(expected)
})

test.each(["OFF", "false", "0"])("OFFLINE_SHELL=%s stops the build instead of leaving the shell on", async (value) => {
  vi.stubEnv("NODE_ENV", "production")
  vi.stubEnv("OFFLINE_SHELL", value)
  vi.resetModules()

  await expect(import("./next.config")).rejects.toThrow("OFFLINE_SHELL")
})

test("in development there is no worker, not even the one of an earlier build", async () => {
  vi.stubEnv("NODE_ENV", "development")
  vi.resetModules()

  expect(await (await import("./next.config")).default.rewrites?.()).toEqual({ beforeFiles: [{ source: "/sw.js", destination: "/no-worker" }] })
})
