import {
  Injectable,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common"
import { ReauthRequiredError } from "../kernel/domain-error.js"
import { superadminAccessOf } from "./admin.guard.js"

@Injectable()
export class RecentSignInGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (!superadminAccessOf(context).hasRecentSignIn) {
      throw new ReauthRequiredError()
    }
    return true
  }
}

/** Every admin route that changes state needs it. */
export function RequireRecentSignIn() {
  return UseGuards(RecentSignInGuard)
}
