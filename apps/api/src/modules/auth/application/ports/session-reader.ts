import type { AuthenticatedUser } from "../../domain/authenticated-user.js"

export const SESSION_READER = Symbol("SessionReader")

export interface SessionReader {
  read(headers: Headers): Promise<AuthenticatedUser | null>
}
