import { describe, expect, it } from "vitest"
import { contentSecurityPolicy } from "./csp"

const SOURCES = { nonce: "bm9uY2U=", apiOrigin: "https://api.example.com", styleHashes: "'sha256-aaa=' 'sha256-bbb='" }

function directivesOf(policy: string) {
  return Object.fromEntries(policy.split("; ").map((directive) => [directive.split(" ")[0], directive.slice(directive.indexOf(" ") + 1)]))
}

describe("contentSecurityPolicy", () => {
  it("allows only what the app uses", () => {
    expect(directivesOf(contentSecurityPolicy(SOURCES))).toEqual({
      "default-src": "'none'",
      "script-src": "'self' 'nonce-bm9uY2U=' 'strict-dynamic'",
      "style-src": "'self' 'sha256-aaa=' 'sha256-bbb='",
      "img-src": "'self' blob: https://api.example.com https://lh3.googleusercontent.com",
      "font-src": "'self'",
      "connect-src": "'self' https://api.example.com",
      "worker-src": "'none'",
      "object-src": "'none'",
      "base-uri": "'none'",
      "form-action": "'none'",
      "frame-ancestors": "'none'",
    })
  })

  it("in development also allows the eval of React and the styles that change live, and nothing else", () => {
    const production = directivesOf(contentSecurityPolicy(SOURCES))

    expect(directivesOf(contentSecurityPolicy({ ...SOURCES, isDev: true }))).toEqual({
      ...production,
      "script-src": "'self' 'nonce-bm9uY2U=' 'strict-dynamic' 'unsafe-eval'",
      "style-src": "'self' 'unsafe-inline'",
    })
  })
})
