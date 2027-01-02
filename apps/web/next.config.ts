import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import type { NextConfig } from "next"
import { API_URL } from "./lib/api-url"
import { libraryStyleHashes } from "./lib/library-style-hashes"

/** The address of an invite opens the group to whoever has it. */
const PRIVATE_ADDRESS = [
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
]

/** What the worker itself may load, whatever the page that it answers may. */
const WORKER_FILE = [
  { key: "Cache-Control", value: "no-store" },
  { key: "Content-Security-Policy", value: "default-src 'none'; connect-src 'self'" },
]

/** The worker keeps this page and serves it with a policy that lets it run. Opened by its address it does nothing. */
const SHELL_PAGE = [
  { key: "Cache-Control", value: "no-store" },
  { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
]

/** The file that the bundle takes, from the package that shows the toasts. */
const uiRequire = createRequire(join(process.cwd(), "../../packages/ui/package.json"))
const SONNER_FILE = join(dirname(uiRequire.resolve("sonner")), "index.mjs")

const isDev = process.env.NODE_ENV === "development"
const isShellOn = shellSetting() === "on" && !isDev

const nextConfig: NextConfig = {
  env: {
    // The build of the worker reads them from here, so that the page it keeps has the policy of the others.
    API_ORIGIN: new URL(API_URL).origin,
    CSP_STYLE_HASHES: libraryStyleHashes(SONNER_FILE),
    OFFLINE_SHELL: isShellOn ? "on" : "off",
  },
  transpilePackages: ["@meujogo/ui"],
  turbopack: {
    rules: {
      // @meujogo/ui imports the brand files with Vite's `?raw` and `?url`, which Turbopack does not handle on its own.
      "*.svg": { condition: { query: "?raw" }, type: "text" },
      "*.webp": { condition: { query: "?url" }, type: "asset" },
    },
  },
  headers: () =>
    Promise.resolve([
      { source: "/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
      { source: "/_global-error", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
      { source: "/invite/:path*", headers: PRIVATE_ADDRESS },
      { source: "/sign-in/:path*", headers: PRIVATE_ADDRESS },
      { source: "/sw.js", headers: WORKER_FILE },
      { source: "/offline/match", headers: SHELL_PAGE },
    ]),
  // A build made in this folder leaves its worker in `public/`, and development has none.
  rewrites: () => Promise.resolve({ beforeFiles: isDev ? [{ source: "/sw.js", destination: "/no-worker" }] : [] }),
}

/** A mistyped "off" stops the build, because it would leave on a worker that someone is trying to remove. */
function shellSetting(): "on" | "off" {
  const value = process.env.OFFLINE_SHELL || "on"
  if (value !== "on" && value !== "off") throw new Error(`OFFLINE_SHELL is ${value}, and has to be on or off.`)
  return value
}

export default nextConfig
