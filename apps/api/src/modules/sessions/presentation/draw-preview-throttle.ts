import type { ExecutionContext } from "@nestjs/common"
import { seconds } from "@nestjs/throttler"

/** Per minute and account. A draw holds the server for much longer than a move. */
export const DRAW_LIMIT = 15
export const MOVE_LIMIT = 60

export const DRAW_PREVIEW_THROTTLE = {
  ttl: seconds(60),
  limit: (context: ExecutionContext) =>
    keepsTeams(context) ? MOVE_LIMIT : DRAW_LIMIT,
  generateKey: (context: ExecutionContext, userId: string) =>
    `draw-preview:${keepsTeams(context) ? "move" : "draw"}:${userId}`,
}

/** The body has not been validated yet: whatever is not `true` counts as a draw. */
function keepsTeams(context: ExecutionContext): boolean {
  const { body } = context.switchToHttp().getRequest<{ body?: unknown }>()
  return (
    typeof body === "object" &&
    body !== null &&
    "keepTeams" in body &&
    body.keepTeams === true
  )
}
