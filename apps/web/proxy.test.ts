// @vitest-environment node
import { NextRequest } from "next/server"
import { afterEach, describe, expect, it, vi } from "vitest"
import nextConfig from "./next.config"
import { config, proxy } from "./proxy"

afterEach(() => vi.unstubAllEnvs())

function answer(environment: string, headers?: HeadersInit) {
  vi.stubEnv("NODE_ENV", environment)
  vi.stubEnv("CSP_STYLE_HASHES", nextConfig.env?.CSP_STYLE_HASHES)
  const response = proxy(new NextRequest("http://localhost/g/racha", { headers }))
  return {
    policy: response.headers.get("Content-Security-Policy") ?? "",
    policyForNext: response.headers.get("x-middleware-request-content-security-policy"),
    nonceForLayout: response.headers.get("x-middleware-request-x-nonce"),
  }
}

const nonceOf = (policy: string) => /'nonce-([^']+)'/.exec(policy)?.[1]

describe("proxy", () => {
  it("gives each answer a nonce of its own, with 128 bits", () => {
    const [first, second] = [answer("production"), answer("production")].map(({ policy }) => nonceOf(policy))

    expect(Buffer.from(first ?? "", "base64")).toHaveLength(16)
    expect(second).not.toBe(first)
  })

  it("hands the same policy and nonce to the render, over what the browser may have sent", () => {
    const { policy, policyForNext, nonceForLayout } = answer("production", {
      "x-nonce": "chosen",
      "Content-Security-Policy": "script-src 'nonce-chosen'",
    })

    expect(policyForNext).toBe(policy)
    expect(nonceForLayout).toBe(nonceOf(policy))
    expect(policy).not.toContain("chosen")
  })

  it.each(["production", "test"])("with NODE_ENV %s, never lets inline code or eval run", (environment) => {
    expect(answer(environment).policy).not.toContain("'unsafe-")
  })

  it("in development, lets the tools of Next work", () => {
    expect(answer("development").policy).toContain("'unsafe-eval'")
  })

  it.each([
    ["on", "'self'"],
    ["off", "'none'"],
  ])("with the shell %s, a page registers workers from %s", (value, sources) => {
    vi.stubEnv("OFFLINE_SHELL", value)

    expect(answer("production").policy).toContain(`worker-src ${sources};`)
  })
})

const hasPolicy = (path: string) => config.matcher.some((matcher) => new RegExp(`^${matcher}$`).test(path))

describe("the addresses with a policy", () => {
  it.each(["/", "/sign-in", "/invite/abc", "/g/racha/sessions/1", "/nothing/here", "/icon.png/x", "/favicon.icon", "/offline", "/offline/match/x"])("%s", (path) => {
    expect(hasPolicy(path)).toBe(true)
  })

  it.each(["/_next/static/chunks/a.js", "/_next/image", "/favicon.ico", "/icon.png", "/apple-icon.png", "/sw.js", "/offline/match"])("not %s, which has its own or is a file", (path) => {
    expect(hasPolicy(path)).toBe(false)
  })
})
