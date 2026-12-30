import {
  Logger,
  Module,
  type MiddlewareConsumer,
  type NestModule,
  type Provider,
} from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import type { Env } from "../../config/env.js"
import { DATABASE, type Database } from "../../db/database.js"
import { privateResponse } from "../../http/private-response.js"
import { EMAIL_SENDER, type EmailSender } from "../../kernel/email-sender.js"
import { OPEN_GAMES, type OpenGames } from "../../kernel/open-games.js"
import { ApproveJoinRequest } from "./application/approve-join-request.js"
import { DeclineJoinRequest } from "./application/decline-join-request.js"
import { GetGroupInvite } from "./application/get-group-invite.js"
import { GetInviteOptions } from "./application/get-invite-options.js"
import { GetInvitedGroup } from "./application/get-invited-group.js"
import { JoinGroup } from "./application/join-group.js"
import { ListGroupJoinRequests } from "./application/list-group-join-requests.js"
import { ListMyJoinRequests } from "./application/list-my-join-requests.js"
import {
  ENTRY_REPOSITORY,
  type EntryRepository,
} from "./application/ports/entry-repository.js"
import {
  INVITE_REPOSITORY,
  type InviteRepository,
} from "./application/ports/invite-repository.js"
import {
  JOIN_ANSWER_NOTICE,
  type JoinAnswerNotice,
} from "./application/ports/join-answer-notice.js"
import {
  JOIN_REQUEST_REPOSITORY,
  type JoinRequestRepository,
} from "./application/ports/join-request-repository.js"
import { ReplaceGroupInvite } from "./application/replace-group-invite.js"
import { DrizzleEntryRepository } from "./infrastructure/drizzle-entry-repository.js"
import { DrizzleInviteRepository } from "./infrastructure/drizzle-invite-repository.js"
import { DrizzleJoinRequestRepository } from "./infrastructure/drizzle-join-request-repository.js"
import { EmailJoinAnswerNotice } from "./infrastructure/email-join-answer-notice.js"
import { randomInviteToken } from "./infrastructure/random-invite-token.js"
import { GroupInviteController } from "./presentation/group-invite.controller.js"
import { GroupJoinRequestsController } from "./presentation/group-join-requests.controller.js"
import { InvitePresenter } from "./presentation/invite-presenter.js"
import { InvitesController } from "./presentation/invites.controller.js"
import { JoinRequestPresenter } from "./presentation/join-request-presenter.js"
import { MyJoinRequestsController } from "./presentation/my-join-requests.controller.js"

const now = () => new Date()

const controllers = [
  InvitesController,
  GroupInviteController,
  GroupJoinRequestsController,
  MyJoinRequestsController,
]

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
  {
    provide: JOIN_REQUEST_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleJoinRequestRepository(db),
  },
  {
    provide: JOIN_ANSWER_NOTICE,
    inject: [EMAIL_SENDER, ConfigService],
    useFactory: (emails: EmailSender, config: ConfigService<Env, true>) =>
      new EmailJoinAnswerNotice(
        emails,
        new Logger("Invites"),
        config.get("WEB_ORIGIN", { infer: true })
      ),
  },
  InvitePresenter,
  JoinRequestPresenter,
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
    inject: [ENTRY_REPOSITORY, OPEN_GAMES],
    useFactory: (entries: EntryRepository, openGames: OpenGames) =>
      new JoinGroup(entries, openGames, now),
  },
  {
    provide: ListMyJoinRequests,
    inject: [JOIN_REQUEST_REPOSITORY],
    useFactory: (requests: JoinRequestRepository) =>
      new ListMyJoinRequests(requests),
  },
  {
    provide: ListGroupJoinRequests,
    inject: [JOIN_REQUEST_REPOSITORY],
    useFactory: (requests: JoinRequestRepository) =>
      new ListGroupJoinRequests(requests),
  },
  {
    provide: ApproveJoinRequest,
    inject: [JOIN_REQUEST_REPOSITORY, JOIN_ANSWER_NOTICE, OPEN_GAMES],
    useFactory: (
      requests: JoinRequestRepository,
      notice: JoinAnswerNotice,
      openGames: OpenGames
    ) => new ApproveJoinRequest(requests, notice, openGames),
  },
  {
    provide: DeclineJoinRequest,
    inject: [JOIN_REQUEST_REPOSITORY, JOIN_ANSWER_NOTICE],
    useFactory: (requests: JoinRequestRepository, notice: JoinAnswerNotice) =>
      new DeclineJoinRequest(requests, notice),
  },
]

@Module({ controllers, providers })
export class InvitesModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(privateResponse).forRoutes(...controllers)
  }
}
