import { createParamDecorator, type ExecutionContext } from "@nestjs/common"
import type { AuthenticatedUser } from "../kernel/authenticated-user.js"
import type { AuthenticatedRequest } from "./session.guard.js"

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().user
)
