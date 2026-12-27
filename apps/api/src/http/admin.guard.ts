import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common"
import {
  AUTHORIZE_SUPERADMIN,
  type AuthorizeSuperadmin,
  type SuperadminAccess,
} from "../kernel/superadmin-access.js"
import type { AuthenticatedRequest } from "./session.guard.js"
import { toWebHeaders } from "./web-headers.js"

export interface AdminRequest extends AuthenticatedRequest {
  superadminAccess: SuperadminAccess
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    @Inject(AUTHORIZE_SUPERADMIN)
    private readonly authorizeSuperadmin: AuthorizeSuperadmin
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AdminRequest>()
    const access = await this.authorizeSuperadmin.execute(toWebHeaders(request))
    request.superadminAccess = access
    request.user = access.user
    return true
  }
}

export function superadminAccessOf(context: ExecutionContext) {
  const { superadminAccess } = context
    .switchToHttp()
    .getRequest<Partial<AdminRequest>>()
  if (!superadminAccess) throw new Error("Admin guard missing on the route")
  return superadminAccess
}
