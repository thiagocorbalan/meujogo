import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ACCOUNT_GAMES, type AccountGames } from "../../kernel/account-games.js"
import { IMAGE_STORE, type ImageStore } from "../../kernel/image-store.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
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
    inject: [
      ACCOUNT_REPOSITORY,
      IMAGE_STORE,
      ACCOUNT_GAMES,
      TRANSACTION_RUNNER,
    ],
    useFactory: (
      accounts: AccountRepository,
      images: ImageStore,
      games: AccountGames,
      transactions: TransactionRunner
    ) => new DeleteAccount(accounts, images, games, transactions),
  },
]

@Module({ controllers: [AccountController], providers })
export class AccountModule {}
