import { Injectable, type ExecutionContext } from "@nestjs/common"
import { ThrottlerGuard, seconds } from "@nestjs/throttler"
import { superadminAccessOf } from "./admin.guard.js"

export const ADMIN_THROTTLERS = [{ ttl: seconds(60), limit: 60 }]

/** Counts per account, adding up every admin route. */
@Injectable()
export class AdminThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(
    _request: Record<string, unknown>,
    context?: ExecutionContext
  ): Promise<string> {
    if (!context) throw new Error("Admin throttler without a context")
    return superadminAccessOf(context).user.id
  }

  protected override generateKey(
    _context: ExecutionContext,
    userId: string
  ): string {
    return `admin:${userId}`
  }
}
