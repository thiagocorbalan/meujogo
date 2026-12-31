import { describe, expect, it } from "vitest"
import { contentSecurityPolicy, shellSecurityPolicy } from "./csp"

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

  it("lets the page register a worker of the site only where there is one", () => {
    const production = directivesOf(contentSecurityPolicy(SOURCES))

    expect(directivesOf(contentSecurityPolicy({ ...SOURCES, hasWorker: true }))).toEqual({ ...production, "worker-src": "'self'" })
  })
})

it("the page kept on the device runs only its own scripts and talks only to the API", () => {
  const { apiOrigin, styleHashes } = SOURCES

  expect(directivesOf(shellSecurityPolicy({ scriptHashes: "'sha256-ccc='", styleHashes, apiOrigin }))).toEqual({
    "default-src": "'none'",
    "script-src": "'self' 'sha256-ccc='",
    "style-src": "'self' 'sha256-aaa=' 'sha256-bbb='",
    "img-src": "'self' https://api.example.com",
    "font-src": "'self'",
    "connect-src": "https://api.example.com",
    "base-uri": "'none'",
    "form-action": "'none'",
    "frame-ancestors": "'none'",
  })
})
