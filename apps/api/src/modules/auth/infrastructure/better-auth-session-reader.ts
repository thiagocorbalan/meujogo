import type { SessionReader } from "../application/ports/session-reader.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { toPlatformRole } from "../../../kernel/platform-role.js"

export interface SessionUser {
  id: string
  name: string
  email: string
  image?: string | null
  role?: string | null
  twoFactorEnabled?: boolean | null
}

export interface SessionApi {
  getSession(input: { headers: Headers }): Promise<{ user: SessionUser } | null>
}

export class BetterAuthSessionReader implements SessionReader {
  constructor(private readonly api: SessionApi) {}

  async read(headers: Headers): Promise<AuthenticatedUser | null> {
    const session = await this.api.getSession({ headers })
    return session ? toAuthenticatedUser(session.user) : null
  }
}

function toAuthenticatedUser(user: SessionUser): AuthenticatedUser {
  return {
    id: user.id,
    name: user.name || null,
    email: user.email,
    image: user.image ?? null,
    platformRole: toPlatformRole(user.role),
    twoFactorEnabled: user.twoFactorEnabled === true,
  }
}
