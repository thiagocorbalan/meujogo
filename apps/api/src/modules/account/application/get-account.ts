import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import {
  decideDeletion,
  type AccountDeletion,
} from "../domain/account-deletion.js"
import type {
  AccountRecord,
  AccountRepository,
} from "./ports/account-repository.js"

export interface AccountOverview extends Pick<
  AccountRecord,
  "id" | "email" | "signInMethod" | "players"
> {
  readonly deletion: AccountDeletion
}

export class GetAccount {
  constructor(private readonly accounts: Pick<AccountRepository, "find">) {}

  async execute(userId: string): Promise<AccountOverview> {
    const account = await this.accounts.find(userId)
    if (!account) throw new UnauthenticatedError()
    const { id, email, signInMethod, players } = account
    return {
      id,
      email,
      signInMethod,
      players,
      deletion: decideDeletion(account),
    }
  }
}
