import type { ImageStore } from "../../../kernel/image-store.js"
import { decideDeletion } from "../domain/account-deletion.js"
import {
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

  async execute(userId: string): Promise<void> {
    const photoKeys = await this.accounts.delete(userId, deleteAccount)
    // A file cannot be restored, so it only goes once the account is really gone.
    await Promise.all(photoKeys.map((key) => this.images.delete(key)))
  }
}

async function deleteAccount(
  account: AccountInDeletion
): Promise<readonly string[]> {
  const deletion = decideDeletion(account)
  if (deletion.outcome === "protected") throw new SuperadminIsProtectedError()
  if (deletion.outcome === "must_transfer") {
    throw new OwnerMustTransferGroupError(deletion.groups)
  }
  if (deletion.outcome === "closes_groups") {
    await account.closeGroups(deletion.groups.map(({ id }) => id))
  }
  const photoKeys = await account.removePlayers()
  await account.erase()
  return photoKeys
}
