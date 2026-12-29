import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import type { AccountNames } from "./ports/account-names.js"

export class RenameAccount {
  constructor(private readonly accounts: AccountNames) {}

  async execute({
    user,
    name,
  }: {
    user: AuthenticatedUser
    name: string
  }): Promise<AuthenticatedUser> {
    const isSaved = await this.accounts.rename(user.id, name)
    if (!isSaved) throw new UnauthenticatedError()
    return { ...user, name }
  }
}
