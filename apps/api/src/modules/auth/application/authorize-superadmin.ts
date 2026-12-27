import { NotFoundError } from "../../../kernel/domain-error.js"
import type {
  AuthorizeSuperadmin as AuthorizeSuperadminPort,
  SuperadminAccess,
} from "../../../kernel/superadmin-access.js"
import type { AccessWindow } from "../domain/access-window.js"
import { requireSuperadmin } from "../domain/auth-session.js"
import type { SessionReader } from "./ports/session-reader.js"

export class AuthorizeSuperadmin implements AuthorizeSuperadminPort {
  constructor(
    private readonly sessions: SessionReader,
    private readonly window: AccessWindow
  ) {}

  async execute(headers: Headers): Promise<SuperadminAccess> {
    const { user, signedInAt, totpVerifiedAt } = requireSuperadmin(
      await this.sessions.read(headers)
    )
    if (!user.twoFactorEnabled || !this.window.contains(totpVerifiedAt)) {
      throw new NotFoundError()
    }
    return { user, hasRecentSignIn: this.window.contains(signedInAt) }
  }
}
