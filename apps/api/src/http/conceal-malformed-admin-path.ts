import { NotFoundException } from "@nestjs/common"

/**
 * Express decodes the params before any guard runs, and its 400 to a broken
 * escape would tell a route that exists from one that does not.
 */
export function concealMalformedAdminPath(
  request: { readonly path: string },
  _response: unknown,
  next: (error?: unknown) => void
): void {
  next(isDecodable(request.path) ? undefined : new NotFoundException())
}

function isDecodable(path: string): boolean {
  try {
    decodeURIComponent(path)
    return true
  } catch {
    return false
  }
}
