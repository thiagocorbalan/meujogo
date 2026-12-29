import { createParamDecorator, type ExecutionContext } from "@nestjs/common"
import type { IncomingMessage } from "node:http"

/**
 * `undefined` only when nothing was sent. A body that no parser took comes as
 * `null`, so that it is refused instead of passing for none.
 */
export const OptionalBody = createParamDecorator(
  (_data: unknown, context: ExecutionContext): unknown => {
    const request = context
      .switchToHttp()
      .getRequest<IncomingMessage & { body?: unknown }>()
    return hasBody(request) ? (request.body ?? null) : undefined
  }
)

function hasBody({ headers }: IncomingMessage): boolean {
  const length = headers["content-length"]
  return (
    headers["transfer-encoding"] !== undefined ||
    (length !== undefined && Number(length) !== 0)
  )
}
