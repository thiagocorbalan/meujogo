import type { NextConfig } from "next"

/** The address of an invite opens the group to whoever has it. */
const PRIVATE_ADDRESS = [
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Cache-Control", value: "private, no-store" },
]

const nextConfig: NextConfig = {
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
      { source: "/invite/:path*", headers: PRIVATE_ADDRESS },
      { source: "/sign-in/:path*", headers: PRIVATE_ADDRESS },
    ]),
}

export default nextConfig
