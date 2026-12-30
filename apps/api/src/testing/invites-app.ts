import { Global, Module } from "@nestjs/common"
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
import { EMAIL_SENDER, type EmailSender } from "../kernel/email-sender.js"
import {
  AUTHORIZE_GROUP_MEMBER,
  type AuthorizeGroupMember,
} from "../kernel/group-access.js"
import { hasMinimumRole } from "../kernel/group-role.js"
import { IMAGE_STORE } from "../kernel/image-store.js"
import { OPEN_GAMES, type OpenGames } from "../kernel/open-games.js"
import { ENTRY_REPOSITORY } from "../modules/invites/application/ports/entry-repository.js"
import { INVITE_REPOSITORY } from "../modules/invites/application/ports/invite-repository.js"
import { JOIN_REQUEST_REPOSITORY } from "../modules/invites/application/ports/join-request-repository.js"
import { InvitesModule } from "../modules/invites/invites.module.js"
import { INVITE_ERROR_RESPONSES } from "../modules/invites/presentation/invite-error-responses.js"
import { UnexpectedErrorFilter } from "../unexpected-error.filter.js"
import type { InMemoryInvites } from "./in-memory-invites.js"

export interface Answer {
  status: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
  headers: Headers
}

export interface InvitesApp {
  /** The account goes in the cookie; `null` has no session. */
  send(
    account: string | null,
    method: string,
    path: string,
    body?: unknown
  ): Promise<Answer>
  close(): Promise<void>
}

export async function startInvitesApp(
  store: InMemoryInvites,
  emails: EmailSender = { send: async () => {} },
  openGames: Pick<OpenGames, "playersChanged"> = { playersChanged: () => {} }
): Promise<InvitesApp> {
  const shared = [
    { provide: DATABASE, useValue: null },
    {
      provide: IMAGE_STORE,
      useValue: { urlOf: (key: string) => `http://api.test/uploads/${key}` },
    },
    { provide: EMAIL_SENDER, useValue: emails },
    { provide: OPEN_GAMES, useValue: openGames },
    {
      provide: ConfigService,
      useValue: { get: () => "https://app.test" },
    },
    { provide: AUTHENTICATE_REQUEST, useValue: sessionsOf(store) },
    { provide: AUTHORIZE_GROUP_MEMBER, useValue: membershipsOf(store) },
  ]

  @Global()
  @Module({ providers: shared, exports: shared.map(({ provide }) => provide) })
  class SharedModule {}

  const moduleRef = await Test.createTestingModule({
    imports: [
      SharedModule,
      ThrottlerModule.forRoot(ADMIN_THROTTLERS),
      InvitesModule,
    ],
    providers: [
      { provide: APP_FILTER, useClass: UnexpectedErrorFilter },
      {
        provide: APP_FILTER,
        useFactory: () => new DomainErrorFilter(INVITE_ERROR_RESPONSES),
      },
    ],
  })
    .overrideProvider(INVITE_REPOSITORY)
    .useValue(store)
    .overrideProvider(ENTRY_REPOSITORY)
    .useValue(store)
    .overrideProvider(JOIN_REQUEST_REPOSITORY)
    .useValue(store)
    .compile()
  const app = moduleRef.createNestApplication({ logger: false })
  await app.listen(0, "127.0.0.1")
  const { port } = app.getHttpServer().address() as AddressInfo

  return {
    close: () => app.close(),
    async send(account, method, path, body) {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        method,
        headers: {
          ...(account && { cookie: account }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      })
      const text = await response.text()
      return {
        status: response.status,
        body: text ? JSON.parse(text) : null,
        headers: response.headers,
      }
    },
  }
}

function sessionsOf(store: InMemoryInvites) {
  return {
    async execute(headers: Headers) {
      const id = headers.get("cookie")
      const account = id ? store.state.accounts[id] : undefined
      if (!account) throw new UnauthenticatedError()
      return { id, ...account }
    },
  }
}

function membershipsOf(store: InMemoryInvites): AuthorizeGroupMember {
  return {
    async execute({ slug, userId, minimumRole }) {
      const group = store.state.groups.find((row) => row.slug === slug)
      const member = group && store.member(group.id, userId)
      if (member?.status !== "active") throw new NotFoundError()
      if (!hasMinimumRole(member.role, minimumRole)) throw new ForbiddenError()
      return {
        groupId: member.groupId,
        slug,
        memberId: member.id,
        role: member.role,
      }
    },
  }
}
