import { isBlank } from "@meujogo/shared"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { toPlatformRole } from "../../../kernel/platform-role.js"
import type { AuthSession } from "../domain/auth-session.js"

export interface SessionUser {
  id: string
  name: string
  email: string
  image?: string | null
  role?: string | null
  twoFactorEnabled?: boolean | null
  banned?: boolean | null
  /** `null` is for good. */
  banExpires?: Date | null
}

export interface BetterAuthSession {
  user: SessionUser
  session: { createdAt: Date; totpVerifiedAt?: Date | null }
}

export function toAuthSession({
  user,
  session,
}: BetterAuthSession): AuthSession {
  return {
    user: toAuthenticatedUser(user),
    signedInAt: session.createdAt,
    totpVerifiedAt: session.totpVerifiedAt ?? null,
  }
}

export function isBanned(
  { banned, banExpires }: Pick<SessionUser, "banned" | "banExpires">,
  now: Date
): boolean {
  return banned === true && (!banExpires || banExpires > now)
}

function toAuthenticatedUser(user: SessionUser): AuthenticatedUser {
  return {
    id: user.id,
    name: isBlank(user.name) ? null : user.name,
    email: user.email,
    image: user.image ?? null,
    platformRole: toPlatformRole(user.role),
    twoFactorEnabled: user.twoFactorEnabled === true,
  }
}
