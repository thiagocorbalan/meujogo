import { NextResponse, type NextRequest } from "next/server"
import { API_URL } from "./lib/api-url"
import { contentSecurityPolicy } from "./lib/csp"

const API_ORIGIN = new URL(API_URL).origin
const NONCE_BYTES = 16

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(NONCE_BYTES))).toString("base64")
  const policy = contentSecurityPolicy({
    nonce,
    apiOrigin: API_ORIGIN,
    styleHashes: process.env.CSP_STYLE_HASHES!,
    hasWorker: process.env.OFFLINE_SHELL === "on",
    isDev: process.env.NODE_ENV === "development",
  })

  // Next reads the nonce of its scripts from the policy of the request.
  const headers = new Headers(request.headers)
  headers.set("Content-Security-Policy", policy)
  headers.set("x-nonce", nonce)

  return NextResponse.next({ request: { headers }, headers: { "Content-Security-Policy": policy } })
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image$|offline/match$|sw\\.js$|favicon\\.ico$|icon\\.png$|apple-icon\\.png$).*)"],
}
