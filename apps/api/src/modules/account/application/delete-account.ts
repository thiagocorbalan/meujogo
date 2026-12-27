import type { ImageStore } from "../../../kernel/image-store.js"
import {
  closesOnly,
  closingGroupIdsOf,
  decideDeletion,
  type ConfirmedDeletion,
} from "../domain/account-deletion.js"
import {
  AccountDeletionChangedError,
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
    private readonly images: Pick<ImageStore, "delete">
  ) {}

  /** Without `confirmed`, deletes whatever there is to delete. */
  async execute(userId: string, confirmed?: ConfirmedDeletion): Promise<void> {
    if (confirmed && confirmed.accountId !== userId) {
      throw new AccountDeletionChangedError()
    }
    const photoKeys = await this.accounts.delete(userId, (account) =>
      deleteAccount(account, confirmed)
    )
    // A file cannot be restored, so it only goes once the account is really gone.
    await Promise.all(photoKeys.map((key) => this.images.delete(key)))
  }
}

async function deleteAccount(
  account: AccountInDeletion,
  confirmed: ConfirmedDeletion | undefined
): Promise<readonly string[]> {
  const deletion = decideDeletion(account)
  if (deletion.outcome === "protected") throw new SuperadminIsProtectedError()
  if (deletion.outcome === "must_transfer") {
    throw new OwnerMustTransferGroupError(deletion.groups)
  }
  if (confirmed && !closesOnly(deletion, confirmed)) {
    throw new AccountDeletionChangedError()
  }
  const closingGroupIds = closingGroupIdsOf(deletion)
  if (closingGroupIds.length > 0) await account.closeGroups(closingGroupIds)
  const photoKeys = await account.removePlayers()
  await account.erase()
  return photoKeys
}
