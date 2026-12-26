import { createParamDecorator, type ExecutionContext } from "@nestjs/common"
import type { GroupAccess } from "../kernel/group-access.js"
import type { GroupRequest } from "./group-role.guard.js"

export const CurrentGroup = createParamDecorator(
  (_data: unknown, context: ExecutionContext): GroupAccess =>
    context.switchToHttp().getRequest<GroupRequest>().groupAccess
)
