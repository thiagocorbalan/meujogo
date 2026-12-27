import type { IncomingMessage } from "node:http"

export function toWebHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    const values = Array.isArray(value) ? value : [value]
    for (const item of values) {
      if (item !== undefined) headers.append(name, item)
    }
  }
  return headers
}
