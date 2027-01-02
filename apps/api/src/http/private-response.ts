interface HeaderResponse {
  setHeader(name: string, value: string): unknown
}

/** For a secret address or content: no copy, no search engine and no other site gets them. */
export function privateResponse(
  _request: unknown,
  response: HeaderResponse,
  next: () => void
): void {
  response.setHeader("Cache-Control", "private, no-store")
  response.setHeader("X-Robots-Tag", "noindex, nofollow")
  response.setHeader("Referrer-Policy", "no-referrer")
  response.setHeader("X-Content-Type-Options", "nosniff")
  next()
}
