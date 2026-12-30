import type { AuthenticatedUser } from "./authenticated-user.js"

export const AUTHENTICATE_REQUEST = Symbol("AuthenticateRequest")

export interface AuthenticateRequest {
  execute(headers: Headers): Promise<AuthenticatedUser>
}

/** The same answer without extending the session, for what checks it again by itself. */
export const CONFIRM_AUTHENTICATION = Symbol("ConfirmAuthentication")
