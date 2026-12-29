import type { IncomingMessage } from "node:http"
import { isIP } from "node:net"
import { toWebHeaders } from "./web-headers.js"

const MAPPED_IPV4_PREFIX = "::ffff:"

/** Trusts a header as the login does: only when it holds a single valid address. */
export function clientIpOf(
  request: IncomingMessage,
  headerNames: readonly string[]
): string {
  const headers = toWebHeaders(request)
  const candidates = [
    ...headerNames.map((name) => headers.get(name)),
    // A link-local connection comes with the network interface after the %.
    request.socket.remoteAddress?.split("%")[0],
  ]
  for (const candidate of candidates) {
    const ip = normalizedIp(candidate)
    if (ip) return ip
  }
  throw new Error("Request without an address")
}

function normalizedIp(value: string | null | undefined): string | null {
  const address = value?.trim().toLowerCase() ?? ""
  // node takes any text after the % as valid.
  if (isIP(address) === 0 || address.includes("%")) return null
  const mapped = address.slice(MAPPED_IPV4_PREFIX.length)
  return address.startsWith(MAPPED_IPV4_PREFIX) && isIP(mapped) === 4
    ? mapped
    : address
}
