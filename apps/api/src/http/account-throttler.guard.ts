import { Injectable, type ExecutionContext } from "@nestjs/common"
import { ThrottlerGuard } from "@nestjs/throttler"
import type { AuthenticatedRequest } from "./session.guard.js"

/** Counts per account, adding up the limited routes of the controller. Goes after `SessionGuard`. */
@Injectable()
export class AccountThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(
    request: Record<string, unknown>
  ): Promise<string> {
    const { user } = request as unknown as Partial<AuthenticatedRequest>
    if (!user) throw new Error("Account throttler without an account")
    return user.id
  }

  protected override generateKey(
    context: ExecutionContext,
    userId: string
  ): string {
    return `account:${context.getClass().name}:${userId}`
  }
}
