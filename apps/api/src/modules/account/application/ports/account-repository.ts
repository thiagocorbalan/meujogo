import type {
  DeletionSubject,
  GroupRef,
} from "../../domain/account-deletion.js"

export const ACCOUNT_REPOSITORY = Symbol("AccountRepository")

export interface AccountPlayer {
  readonly group: GroupRef
  readonly player: {
    readonly id: string
    readonly name: string
    readonly nickname: string | null
    readonly avatarKey: string | null
  }
}

export interface AccountRecord extends DeletionSubject {
  readonly id: string
  readonly email: string
  readonly signInMethod: "google" | "email_code"
  readonly players: readonly AccountPlayer[]
}

/** The account under the lock: what it reads does not change until the end. */
export interface AccountInDeletion extends DeletionSubject {
  /** Also drops the requests to join them. */
  closeGroups(groupIds: readonly string[]): Promise<void>
  /** Takes the person out of the players and returns the keys of the photos. */
  removePlayers(): Promise<readonly string[]>
  /** The account and everything that points to it, the players apart. */
  erase(): Promise<void>
}

export interface AccountRepository {
  find(userId: string): Promise<AccountRecord | null>
  /**
   * Everything or nothing. Throws `UnauthenticatedError` when the account is
   * already gone, and `AccountBusyError` when its turn does not come.
   */
  delete<Result>(
    userId: string,
    work: (account: AccountInDeletion) => Promise<Result>
  ): Promise<Result>
}
