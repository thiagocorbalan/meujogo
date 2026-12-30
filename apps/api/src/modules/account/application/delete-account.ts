import type { AccountGames } from "../../../kernel/account-games.js"
import type { ImageStore } from "../../../kernel/image-store.js"
import type { TransactionRunner } from "../../../kernel/transaction-runner.js"
import {
  closesOnly,
  closingGroupIdsOf,
  decideDeletion,
  type ConfirmedDeletion,
} from "../domain/account-deletion.js"
import {
  AccountDeletionChangedError,
  AccountInGameError,
  OwnerMustTransferGroupError,
  SuperadminIsProtectedError,
} from "../domain/account-errors.js"
import type {
  AccountInDeletion,
  AccountRepository,
} from "./ports/account-repository.js"

export class DeleteAccount {
  constructor(
    private readonly accounts: Pick<AccountRepository, "delete">,
    private readonly images: Pick<ImageStore, "delete">,
    private readonly games: AccountGames,
    private readonly transactions: TransactionRunner
  ) {}

  /** Without `confirmed`, deletes whatever there is to delete. */
  async execute(userId: string, confirmed?: ConfirmedDeletion): Promise<void> {
    if (confirmed && confirmed.accountId !== userId) {
      throw new AccountDeletionChangedError()
    }
    const photoKeys = await this.transactions.run(() =>
      this.accounts.delete(userId, async (account) => {
        const closingGroupIds = decideClosingGroups(account, confirmed)
        if (await this.games.isPlaying(userId)) throw new AccountInGameError()
        if (closingGroupIds.length > 0) {
          await account.closeGroups(closingGroupIds)
        }
        await this.games.cancelAttendance(userId)
        const removedPhotoKeys = await account.removePlayers()
        await account.erase()
        return removedPhotoKeys
      })
    )
    // A file cannot be restored, so it only goes once the account is really gone.
    await Promise.all(photoKeys.map((key) => this.images.delete(key)))
  }
}

/** Throws when the account cannot be deleted. */
function decideClosingGroups(
  account: AccountInDeletion,
  confirmed: ConfirmedDeletion | undefined
): readonly string[] {
  const deletion = decideDeletion(account)
  if (deletion.outcome === "protected") throw new SuperadminIsProtectedError()
  if (deletion.outcome === "must_transfer") {
    throw new OwnerMustTransferGroupError(deletion.groups)
  }
  if (confirmed && !closesOnly(deletion, confirmed)) {
    throw new AccountDeletionChangedError()
  }
  return closingGroupIdsOf(deletion)
}
