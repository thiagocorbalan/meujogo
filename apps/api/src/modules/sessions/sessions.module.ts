import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { CancelSession } from "./application/cancel-session.js"
import { CreateSession } from "./application/create-session.js"
import { GetCurrentSession } from "./application/get-current-session.js"
import { GetSession } from "./application/get-session.js"
import {
  CURRENT_SESSION_READER,
  type CurrentSessionReader,
} from "./application/ports/current-session-reader.js"
import {
  SESSION_CANCELER,
  type SessionCanceler,
} from "./application/ports/session-canceler.js"
import {
  SESSION_FINDER,
  type SessionFinder,
} from "./application/ports/session-finder.js"
import {
  SESSION_LOCK,
  type SessionLock,
} from "./application/ports/session-lock.js"
import {
  SESSION_SCHEDULER,
  type SessionScheduler,
} from "./application/ports/session-scheduler.js"
import { DrizzleSessionReader } from "./infrastructure/drizzle-session-reader.js"
import { DrizzleSessionScheduler } from "./infrastructure/drizzle-session-scheduler.js"
import { DrizzleSessionWriter } from "./infrastructure/drizzle-session-writer.js"
import { SessionTransactionRunner } from "./infrastructure/session-transaction-runner.js"
import { SessionsController } from "./presentation/sessions.controller.js"

const now = () => new Date()

const adapters: Provider[] = [
  {
    provide: SessionTransactionRunner,
    inject: [TRANSACTION_RUNNER, DATABASE],
    useFactory: (transactions: TransactionRunner, db: Database) =>
      new SessionTransactionRunner(transactions, db),
  },
  {
    provide: DrizzleSessionReader,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionReader(db),
  },
  { provide: SESSION_FINDER, useExisting: DrizzleSessionReader },
  { provide: CURRENT_SESSION_READER, useExisting: DrizzleSessionReader },
  {
    provide: DrizzleSessionWriter,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionWriter(db),
  },
  { provide: SESSION_LOCK, useExisting: DrizzleSessionWriter },
  { provide: SESSION_CANCELER, useExisting: DrizzleSessionWriter },
  {
    provide: SESSION_SCHEDULER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleSessionScheduler(db),
  },
]

const useCases: Provider[] = [
  {
    provide: GetCurrentSession,
    inject: [CURRENT_SESSION_READER],
    useFactory: (sessions: CurrentSessionReader) =>
      new GetCurrentSession(sessions, now),
  },
  {
    provide: CreateSession,
    inject: [SessionTransactionRunner, SESSION_SCHEDULER],
    useFactory: (
      transactions: TransactionRunner,
      scheduler: SessionScheduler
    ) => new CreateSession(transactions, scheduler),
  },
  {
    provide: GetSession,
    inject: [SESSION_FINDER],
    useFactory: (sessions: SessionFinder) => new GetSession(sessions),
  },
  {
    provide: CancelSession,
    inject: [SessionTransactionRunner, SESSION_LOCK, SESSION_CANCELER],
    useFactory: (
      transactions: TransactionRunner,
      sessions: SessionLock,
      canceler: SessionCanceler
    ) => new CancelSession(transactions, sessions, canceler, now),
  },
]

@Module({
  controllers: [SessionsController],
  providers: [...adapters, ...useCases],
})
export class SessionsModule {}
