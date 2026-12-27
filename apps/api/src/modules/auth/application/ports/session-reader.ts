import type { AuthSession } from "../../domain/auth-session.js"

export const SESSION_READER = Symbol("SessionReader")

export interface SessionReader {
  read(headers: Headers): Promise<AuthSession | null>
}
