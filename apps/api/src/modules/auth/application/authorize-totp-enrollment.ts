import { ReauthRequiredError } from "../../../kernel/domain-error.js"
import type { AccessWindow } from "../domain/access-window.js"
import { requireSuperadmin, type AuthSession } from "../domain/auth-session.js"

export class AuthorizeTotpEnrollment {
  constructor(private readonly window: AccessWindow) {}

  execute(session: AuthSession | null): void {
    const { signedInAt } = requireSuperadmin(session)
    if (!this.window.contains(signedInAt)) throw new ReauthRequiredError()
  }
}
