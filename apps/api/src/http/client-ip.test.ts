import type { IncomingMessage } from "node:http"
import { describe, expect, it } from "vitest"
import { clientIpOf } from "./client-ip.js"

const HEADERS = ["cf-connecting-ip", "x-forwarded-for"]

function requestWith(
  headers: Record<string, string | string[]>,
  remoteAddress: string | undefined = "192.0.2.9"
) {
  return { headers, socket: { remoteAddress } } as unknown as IncomingMessage
}

describe("clientIpOf", () => {
  it.each([
    [{ "cf-connecting-ip": "203.0.113.7" }, "203.0.113.7"],
    [{ "x-forwarded-for": " 203.0.113.7 " }, "203.0.113.7"],
    [{ "cf-connecting-ip": "2001:DB8::1" }, "2001:db8::1"],
    [{ "cf-connecting-ip": "::ffff:203.0.113.7" }, "203.0.113.7"],
    [
      { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" },
      "203.0.113.7",
    ],
    [
      { "cf-connecting-ip": "nope", "x-forwarded-for": "198.51.100.1" },
      "198.51.100.1",
    ],
  ])("reads %j in the order of the configuration", (headers, ip) => {
    expect(clientIpOf(requestWith(headers), HEADERS)).toBe(ip)
  })

  it.each<Record<string, string | string[]>>([
    {},
    { "x-real-ip": "203.0.113.7" },
    { "x-forwarded-for": "" },
    { "x-forwarded-for": "unknown" },
    { "x-forwarded-for": "203.0.113.7:4000" },
    { "x-forwarded-for": "999.1.1.1" },
    { "x-forwarded-for": "<script>" },
    { "x-forwarded-for": "a".repeat(8000) },
    { "x-forwarded-for": `fe80::1%${"a".repeat(8000)}` },
    // Anyone writes the first address of a chain, so the login does not trust it either.
    { "x-forwarded-for": "203.0.113.7, 198.51.100.1" },
    { "x-forwarded-for": ["203.0.113.7", "198.51.100.1"] },
  ])("falls back to the connection with %j", (headers) => {
    expect(clientIpOf(requestWith(headers), HEADERS)).toBe("192.0.2.9")
  })

  it.each([
    ["::ffff:127.0.0.1", "127.0.0.1"],
    ["fe80::1%eth0", "fe80::1"],
  ])("normalizes the address %s of the connection", (address, ip) => {
    expect(clientIpOf(requestWith({}, address), HEADERS)).toBe(ip)
  })

  it("fails when the connection is gone", () => {
    const request = { headers: {}, socket: {} } as unknown as IncomingMessage

    expect(() => clientIpOf(request, HEADERS)).toThrow("without an address")
  })
})
