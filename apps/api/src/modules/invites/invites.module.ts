import {
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type Provider,
} from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { privateResponse } from "../../http/private-response.js"
import { GetGroupInvite } from "./application/get-group-invite.js"
import { GetInviteOptions } from "./application/get-invite-options.js"
import { GetInvitedGroup } from "./application/get-invited-group.js"
import { JoinGroup } from "./application/join-group.js"
import {
  ENTRY_REPOSITORY,
  type EntryRepository,
} from "./application/ports/entry-repository.js"
import {
  INVITE_REPOSITORY,
  type InviteRepository,
} from "./application/ports/invite-repository.js"
import { ReplaceGroupInvite } from "./application/replace-group-invite.js"
import { DrizzleEntryRepository } from "./infrastructure/drizzle-entry-repository.js"
import { DrizzleInviteRepository } from "./infrastructure/drizzle-invite-repository.js"
import { randomInviteToken } from "./infrastructure/random-invite-token.js"
import { GroupInviteController } from "./presentation/group-invite.controller.js"
import { InvitePresenter } from "./presentation/invite-presenter.js"
import { InvitesController } from "./presentation/invites.controller.js"

const now = () => new Date()

const controllers = [InvitesController, GroupInviteController]

const providers: Provider[] = [
  {
    provide: INVITE_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleInviteRepository(db),
  },
  {
    provide: ENTRY_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleEntryRepository(db),
  },
  InvitePresenter,
  {
    provide: GetGroupInvite,
    inject: [INVITE_REPOSITORY],
    useFactory: (invites: InviteRepository) => new GetGroupInvite(invites, now),
  },
  {
    provide: ReplaceGroupInvite,
    inject: [INVITE_REPOSITORY],
    useFactory: (invites: InviteRepository) =>
      new ReplaceGroupInvite(invites, randomInviteToken, now),
  },
  {
    provide: GetInvitedGroup,
    inject: [INVITE_REPOSITORY],
    useFactory: (invites: InviteRepository) =>
      new GetInvitedGroup(invites, now),
  },
  {
    provide: GetInviteOptions,
    inject: [GetInvitedGroup, INVITE_REPOSITORY],
    useFactory: (getInvitedGroup: GetInvitedGroup, invites: InviteRepository) =>
      new GetInviteOptions(getInvitedGroup, invites),
  },
  {
    provide: JoinGroup,
    inject: [ENTRY_REPOSITORY],
    useFactory: (entries: EntryRepository) => new JoinGroup(entries, now),
  },
]

@Module({ controllers, providers })
export class InvitesModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(privateResponse).forRoutes(...controllers)
  }
}
