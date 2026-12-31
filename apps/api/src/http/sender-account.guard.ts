import {
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common"
import { SENDER_ACCOUNT_HEADER } from "@meujogo/shared"
import type { GroupRequest } from "./group-role.guard.js"
import { SenderChangedError } from "./sender-changed.error.js"
import type { AuthenticatedRequest } from "./session.guard.js"
import { ValidationFailedError } from "./validation-failed.error.js"

const MISSING_SENDER = "Atualize a página e tente de novo."

/** The header can only refuse: who is asking is always the account of the session. */
@Injectable()
export class SenderAccountGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Partial<GroupRequest>>()
    const { user, groupAccess } = request
    if (!user) throw new Error("Sender asked before the session")
    if (groupAccess) throw new Error("Sender asked after the role in the group")
    if (senderOf(request) !== user.id) throw new SenderChangedError()
    return true
  }
}

function senderOf({ headersDistinct }: Partial<AuthenticatedRequest>): string {
  const lines = headersDistinct?.[SENDER_ACCOUNT_HEADER.toLowerCase()] ?? []
  // A client may send a repeated header as a single line, with commas.
  const [sender, ...others] = lines.flatMap((line) => line.split(","))
  if (!sender?.trim() || others.length > 0) {
    throw new ValidationFailedError({
      [SENDER_ACCOUNT_HEADER]: [MISSING_SENDER],
    })
  }
  return sender
}
