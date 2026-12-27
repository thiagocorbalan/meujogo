export const USED_TOTP_CODES = Symbol("UsedTotpCodes")

export interface UsedTotpCodes {
  /** Marks the code as used; false when the account already used it. */
  claim(userId: string, code: string): Promise<boolean>
}
