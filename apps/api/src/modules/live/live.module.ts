import { Global, Logger, Module, type OnModuleDestroy } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import {
  CONFIRM_AUTHENTICATION,
  type AuthenticateRequest,
} from "../../kernel/authenticate-request.js"
import {
  AUTHORIZE_GROUP_MEMBER,
  type AuthorizeGroupMember,
} from "../../kernel/group-access.js"
import { LIVE_UPDATES } from "../../kernel/live-updates.js"
import {
  AFTER_COMMIT,
  type AfterCommit,
} from "../../kernel/transaction-runner.js"
import { ListenToSession } from "./application/listen-to-session.js"
import { LiveHub } from "./application/live-hub.js"
import {
  SESSION_DIRECTORY,
  type SessionDirectory,
} from "./application/ports/session-directory.js"
import { AfterCommitLiveUpdates } from "./infrastructure/after-commit-live-updates.js"
import { DrizzleSessionDirectory } from "./infrastructure/drizzle-session-directory.js"
import { LiveController } from "./presentation/live.controller.js"

const logger = new Logger("LiveUpdates")

// Driver errors put query params in the message, so only the name is logged.
const reportFailure = (error: unknown) =>
  logger.warn(
    `Live updates failed (${error instanceof Error ? error.name : typeof error})`
  )

const reportFull = (connections: number) =>
  logger.warn(`Live updates are full (${String(connections)} connections)`)

@Global()
@Module({
  controllers: [LiveController],
  providers: [
    {
      provide: LiveHub,
      useFactory: () => new LiveHub(reportFailure, reportFull),
    },
    {
      provide: LIVE_UPDATES,
      inject: [AFTER_COMMIT, LiveHub],
      useFactory: (transactions: AfterCommit, hub: LiveHub) =>
        new AfterCommitLiveUpdates(transactions, hub, reportFailure),
    },
    {
      provide: SESSION_DIRECTORY,
      inject: [DATABASE],
      useFactory: (db: Database) => new DrizzleSessionDirectory(db),
    },
    {
      provide: ListenToSession,
      inject: [
        SESSION_DIRECTORY,
        LiveHub,
        CONFIRM_AUTHENTICATION,
        AUTHORIZE_GROUP_MEMBER,
      ],
      useFactory: (
        sessions: SessionDirectory,
        hub: LiveHub,
        confirmAuthentication: AuthenticateRequest,
        authorizeGroupMember: AuthorizeGroupMember
      ) =>
        new ListenToSession(
          sessions,
          hub,
          confirmAuthentication,
          authorizeGroupMember
        ),
    },
  ],
  exports: [LIVE_UPDATES],
})
export class LiveModule implements OnModuleDestroy {
  constructor(private readonly hub: LiveHub) {}

  /** Before the server closes: it waits for the open connections. */
  onModuleDestroy(): void {
    this.hub.closeAll()
  }
}
