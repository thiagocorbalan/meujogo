import {
  AccountNotFoundError,
  AnotherSuperadminError,
} from "../domain/auth-errors.js"
import { EmailAddress } from "../domain/email-address.js"
import type {
  PlatformAccounts,
  PlatformAccountsLock,
} from "./ports/platform-accounts.js"

export type PromotionOutcome = "promoted" | "already_superadmin"

export class PromoteSuperadmin {
  constructor(private readonly lock: PlatformAccountsLock) {}

  async execute(email: string): Promise<PromotionOutcome> {
    const address = EmailAddress.parse(email)
    return this.lock.exclusively((accounts) => promote(accounts, address))
  }
}

async function promote(
  accounts: PlatformAccounts,
  email: EmailAddress
): Promise<PromotionOutcome> {
  const id = await accounts.findIdByEmail(email)
  if (!id) throw new AccountNotFoundError()
  const superadmins = await accounts.listSuperadminIds()
  if (superadmins.some((other) => other !== id)) {
    throw new AnotherSuperadminError()
  }
  if (superadmins.includes(id)) return "already_superadmin"
  await accounts.makeSuperadmin(id)
  // Someone else may hold an older session, and it would be enough to enroll an authenticator.
  await accounts.endSessions(id)
  return "promoted"
}
