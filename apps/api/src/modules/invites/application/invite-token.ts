import { inviteTokenSchema } from "@meujogo/shared"
import { InviteExpiredError } from "../domain/invite-errors.js"

/** A malformed token is a link that does not exist, and never gets to the database. */
export function requireWellFormed(token: string): void {
  if (!inviteTokenSchema.safeParse(token).success) {
    throw new InviteExpiredError()
  }
}
