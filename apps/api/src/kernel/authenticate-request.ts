import type { AuthenticatedUser } from "./authenticated-user.js"

export const AUTHENTICATE_REQUEST = Symbol("AuthenticateRequest")

export interface AuthenticateRequest {
  execute(headers: Headers): Promise<AuthenticatedUser>
}
