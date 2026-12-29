import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { IMAGE_STORE, type ImageStore } from "../../kernel/image-store.js"
import { DeleteAccount } from "./application/delete-account.js"
import { GetAccount } from "./application/get-account.js"
import {
  ACCOUNT_REPOSITORY,
  type AccountRepository,
} from "./application/ports/account-repository.js"
import { DrizzleAccountRepository } from "./infrastructure/drizzle-account-repository.js"
import { AccountController } from "./presentation/account.controller.js"

const now = () => new Date()

const providers: Provider[] = [
  {
    provide: ACCOUNT_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAccountRepository(db, now),
  },
  {
    provide: GetAccount,
    inject: [ACCOUNT_REPOSITORY],
    useFactory: (accounts: AccountRepository) => new GetAccount(accounts),
  },
  {
    provide: DeleteAccount,
    inject: [ACCOUNT_REPOSITORY, IMAGE_STORE],
    useFactory: (accounts: AccountRepository, images: ImageStore) =>
      new DeleteAccount(accounts, images),
  },
]

@Module({ controllers: [AccountController], providers })
export class AccountModule {}
