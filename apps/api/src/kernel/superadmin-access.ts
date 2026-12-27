import type { AuthenticatedUser } from "./authenticated-user.js"

export interface SuperadminAccess {
  readonly user: AuthenticatedUser
  readonly hasRecentSignIn: boolean
}

export const AUTHORIZE_SUPERADMIN = Symbol("AuthorizeSuperadmin")

export interface AuthorizeSuperadmin {
  /** Fails with NotFoundError for anyone but the superadmin with a recent code. */
  execute(headers: Headers): Promise<SuperadminAccess>
}
