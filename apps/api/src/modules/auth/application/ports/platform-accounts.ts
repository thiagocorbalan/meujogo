import type { EmailAddress } from "../../domain/email-address.js"

export interface PlatformAccounts {
  findIdByEmail(email: EmailAddress): Promise<string | null>
  listSuperadminIds(): Promise<string[]>
  makeSuperadmin(id: string): Promise<void>
  endSessions(id: string): Promise<void>
}

export interface PlatformAccountsLock {
  /** Runs alone, so two promotions never see each other half done. */
  exclusively<T>(run: (accounts: PlatformAccounts) => Promise<T>): Promise<T>
}
