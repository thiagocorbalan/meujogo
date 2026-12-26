import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import {
  AUTHORIZE_GROUP_MEMBER,
  type AuthorizeGroupMember,
  type GroupAccess,
} from "../kernel/group-access.js"
import type { GroupRole } from "../kernel/group-role.js"
import type { AuthenticatedRequest } from "./session.guard.js"

export const MINIMUM_GROUP_ROLE = Symbol("MinimumGroupRole")

export interface GroupRequest extends AuthenticatedRequest {
  params: Record<string, string | undefined>
  groupAccess: GroupAccess
}

@Injectable()
export class GroupRoleGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AUTHORIZE_GROUP_MEMBER)
    private readonly authorizeGroupMember: AuthorizeGroupMember
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<GroupRequest>()
    request.groupAccess = await this.authorizeGroupMember.execute({
      slug: required(request.params.slug, "a :slug param"),
      userId: required(request.user, "an authenticated user").id,
      minimumRole: required(this.minimumRole(context), "a minimum role"),
    })
    return true
  }

  private minimumRole(context: ExecutionContext): GroupRole | undefined {
    return this.reflector.getAllAndOverride<GroupRole | undefined>(
      MINIMUM_GROUP_ROLE,
      [context.getHandler(), context.getClass()]
    )
  }
}

function required<T>(value: T | undefined, description: string): T {
  if (!value) throw new Error(`Group route without ${description}`)
  return value
}
