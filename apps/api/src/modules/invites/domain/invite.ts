import { GroupUnavailableError, InviteExpiredError } from "./invite-errors.js"
import { isAvailable, type InvitedGroup } from "./invited-group.js"

const VALIDITY_MS = 7 * 24 * 60 * 60 * 1000

export interface Invite {
  readonly token: string
  readonly expiresAt: Date
}

export interface FoundInvite {
  readonly expiresAt: Date
  readonly group: InvitedGroup
}

export function newInvite(token: string, now: Date): Invite {
  return { token, expiresAt: new Date(now.getTime() + VALIDITY_MS) }
}

export function isValid(
  { expiresAt }: Pick<Invite, "expiresAt">,
  now: Date
): boolean {
  return now < expiresAt
}

/** The group comes before the date: a new link would not open it either. */
export function requireOpen(
  invite: FoundInvite | null,
  now: Date
): InvitedGroup {
  if (!invite) throw new InviteExpiredError()
  if (!isAvailable(invite.group)) throw new GroupUnavailableError()
  if (!isValid(invite, now)) throw new InviteExpiredError()
  return invite.group
}
