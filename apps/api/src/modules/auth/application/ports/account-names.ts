export const ACCOUNT_NAMES = Symbol("AccountNames")

export interface AccountNames {
  /** `false` means that the account does not exist. */
  rename(userId: string, name: string): Promise<boolean>
}
