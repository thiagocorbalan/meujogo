import { Global, Module, type INestApplication } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { APP_FILTER } from "@nestjs/core"
import { Test } from "@nestjs/testing"
import { ThrottlerModule } from "@nestjs/throttler"
import type { AddressInfo } from "node:net"
import { DATABASE } from "../db/database.js"
import { ADMIN_THROTTLERS } from "../http/admin-throttler.guard.js"
import { DomainErrorFilter } from "../http/domain-error.filter.js"
import { AUTHENTICATE_REQUEST } from "../kernel/authenticate-request.js"
import {
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
} from "../kernel/domain-error.js"
import { AUTHORIZE_GROUP_MEMBER } from "../kernel/group-access.js"
import { hasMinimumRole, type GroupRole } from "../kernel/group-role.js"
import { IMAGE_STORE } from "../kernel/image-store.js"
import { LIVE_UPDATES } from "../kernel/live-updates.js"
import { PRIVATE_IMAGE_STORE } from "../kernel/private-image-store.js"
import { READ_SNAPSHOT } from "../kernel/read-snapshot.js"
import {
  AFTER_COMMIT,
  TRANSACTION_RUNNER,
} from "../kernel/transaction-runner.js"
import { VENUE_VESTS } from "../kernel/venue-vests.js"
import { AfterCommitLiveUpdates } from "../modules/live/infrastructure/after-commit-live-updates.js"
import { ACCOUNT_ATTENDANCE } from "../modules/sessions/application/ports/account-attendance.js"
import { ROSTER_READER } from "../modules/sessions/application/ports/attendance-roster.js"
import { ATTENDANCE_WRITER } from "../modules/sessions/application/ports/attendance-writer.js"
import { CHAMPION_PHOTO_READER } from "../modules/sessions/application/ports/champion-photo-store.js"
import { CLOSING_READER } from "../modules/sessions/application/ports/closing-reader.js"
import { DRAW_WRITER } from "../modules/sessions/application/ports/draw-writer.js"
import { GOAL_HISTORY } from "../modules/sessions/application/ports/goal-history.js"
import {
  MATCH_EVENT_READER,
  MATCH_EVENT_WRITER,
} from "../modules/sessions/application/ports/match-event-store.js"
import {
  MATCH_READER,
  MATCH_WRITER,
} from "../modules/sessions/application/ports/match-store.js"
import { OPEN_GAMES_READER } from "../modules/sessions/application/ports/open-games-reader.js"
import { PLAYER_ATTRIBUTES_READER } from "../modules/sessions/application/ports/player-attributes-reader.js"
import { PLAYER_REGISTRY } from "../modules/sessions/application/ports/player-registry.js"
import {
  ROTATION_READER,
  ROTATION_WRITER,
} from "../modules/sessions/application/ports/rotation-store.js"
import { SESSION_FINDER } from "../modules/sessions/application/ports/session-finder.js"
import {
  OPEN_SESSIONS_LOCK,
  SESSION_LOCK,
} from "../modules/sessions/application/ports/session-lock.js"
import {
  SESSION_RESULT_READER,
  SESSION_RESULT_WRITER,
} from "../modules/sessions/application/ports/session-result-store.js"
import {
  SETUP_READER,
  SETUP_WRITER,
} from "../modules/sessions/application/ports/setup-store.js"
import { VEST_SET_READER } from "../modules/sessions/application/ports/vest-set-reader.js"
import { SessionTransactionRunner } from "../modules/sessions/infrastructure/session-transaction-runner.js"
import { SESSION_ERROR_RESPONSES } from "../modules/sessions/presentation/session-error-responses.js"
import { SessionsModule } from "../modules/sessions/sessions.module.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import type { InMemoryAttendance } from "./in-memory-attendance.js"

/** The cookie is the id of the account. Anyone else is a stranger to every group. */
const ROLES: Record<string, GroupRole> = {
  olga: "owner",
  ana: "admin",
  mila: "moderator",
  pedro: "player",
  rui: "player",
  visitor: "player",
}

/** The slug of each group is its id. */
export async function openSessionsApp(
  store: InMemoryAttendance
): Promise<{ app: INestApplication; url: string }> {
  const shared = [
    { provide: DATABASE, useValue: null },
    { provide: TRANSACTION_RUNNER, useValue: store },
    {
      provide: READ_SNAPSHOT,
      useValue: { inSnapshot: (work: () => unknown) => work() },
    },
    { provide: AFTER_COMMIT, useValue: store },
    { provide: VENUE_VESTS, useValue: store.venueVests },
    {
      provide: LIVE_UPDATES,
      useValue: new AfterCommitLiveUpdates(
        store,
        { publish: (change) => store.published.push(change) },
        (error) => {
          throw error
        }
      ),
    },
    {
      provide: IMAGE_STORE,
      useValue: { urlOf: (key: string) => `https://api.test/uploads/${key}` },
    },
    {
      provide: PRIVATE_IMAGE_STORE,
      useValue: { listSavedBefore: async () => [] },
    },
    {
      provide: ConfigService,
      useValue: new ConfigService({ BETTER_AUTH_URL: "https://api.test" }),
    },
    {
      provide: AUTHENTICATE_REQUEST,
      useValue: {
        execute: async (headers: Headers) => {
          const id = headers.get("cookie")
          if (!id) throw new UnauthenticatedError()
          return { id, name: null, email: `${id}@example.com`, image: null }
        },
      },
    },
    {
      provide: AUTHORIZE_GROUP_MEMBER,
      useValue: {
        execute: async (input: {
          slug: string
          userId: string
          minimumRole: GroupRole
        }) => {
          const role = ROLES[input.userId]
          if (!role) throw new NotFoundError()
          if (!hasMinimumRole(role, input.minimumRole)) {
            throw new ForbiddenError()
          }
          return {
            groupId: input.slug,
            slug: input.slug,
            memberId: "member_1",
            role,
          }
        },
      },
    },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const builder = Test.createTestingModule({
    imports: [
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      SharedModule,
      SessionsModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(SESSION_ERROR_RESPONSES),
      },
    ],
  })
  for (const port of [
    SessionTransactionRunner,
    SESSION_FINDER,
    SESSION_LOCK,
    OPEN_SESSIONS_LOCK,
    OPEN_GAMES_READER,
    ROSTER_READER,
    ATTENDANCE_WRITER,
    PLAYER_REGISTRY,
    ACCOUNT_ATTENDANCE,
    DRAW_WRITER,
    PLAYER_ATTRIBUTES_READER,
    VEST_SET_READER,
    SETUP_READER,
    SETUP_WRITER,
    MATCH_READER,
    MATCH_WRITER,
    MATCH_EVENT_READER,
    MATCH_EVENT_WRITER,
    GOAL_HISTORY,
    ROTATION_READER,
    ROTATION_WRITER,
    SESSION_RESULT_READER,
    SESSION_RESULT_WRITER,
    CLOSING_READER,
    CHAMPION_PHOTO_READER,
  ]) {
    builder.overrideProvider(port).useValue(store)
  }
  const app = (await builder.compile()).createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  const url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`
  return { app, url }
}
