import { SetMetadata, UseGuards, applyDecorators } from "@nestjs/common"
import type { GroupRole } from "../kernel/group-role.js"
import { GroupRoleGuard, MINIMUM_GROUP_ROLE } from "./group-role.guard.js"
import { SenderAccountGuard } from "./sender-account.guard.js"
import { SessionGuard } from "./session.guard.js"

/**
 * Takes the place of `@RequireGroupRole` in what a device may send long after it was
 * marked: only the account that marked it can send it.
 */
export function RequireSenderWithGroupRole(minimum: GroupRole) {
  return applyDecorators(
    SetMetadata(MINIMUM_GROUP_ROLE, minimum),
    UseGuards(SessionGuard, SenderAccountGuard, GroupRoleGuard)
  )
}
