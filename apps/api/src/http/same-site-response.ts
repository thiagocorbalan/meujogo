interface HeaderResponse {
  setHeader(name: string, value: string): unknown
}

/** The browser refuses it to the pages of another site. The port and the subdomain do not matter. */
export function sameSiteResponse(
  _request: unknown,
  response: HeaderResponse,
  next: () => void
): void {
  response.setHeader("Cross-Origin-Resource-Policy", "same-site")
  next()
}
