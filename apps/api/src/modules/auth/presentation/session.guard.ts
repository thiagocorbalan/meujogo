import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common"
import type { IncomingMessage } from "node:http"
import { GetCurrentUser } from "../application/get-current-user.js"
import type { AuthenticatedUser } from "../domain/authenticated-user.js"

export interface AuthenticatedRequest extends IncomingMessage {
  user: AuthenticatedUser
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly getCurrentUser: GetCurrentUser) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    request.user = await this.getCurrentUser.execute(toWebHeaders(request))
    return true
  }
}

function toWebHeaders(request: IncomingMessage): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(request.headers)) {
    const values = Array.isArray(value) ? value : [value]
    for (const item of values) {
      if (item !== undefined) headers.append(name, item)
    }
  }
  return headers
}
