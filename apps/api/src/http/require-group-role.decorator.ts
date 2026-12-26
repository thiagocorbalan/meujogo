import { SetMetadata, UseGuards, applyDecorators } from "@nestjs/common"
import type { GroupRole } from "../kernel/group-role.js"
import { GroupRoleGuard, MINIMUM_GROUP_ROLE } from "./group-role.guard.js"
import { SessionGuard } from "./session.guard.js"

export function RequireGroupRole(minimum: GroupRole) {
  return applyDecorators(
    SetMetadata(MINIMUM_GROUP_ROLE, minimum),
    UseGuards(SessionGuard, GroupRoleGuard)
  )
}
