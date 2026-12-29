import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { ChangeMemberRole } from "./application/change-member-role.js"
import { ListMembers } from "./application/list-members.js"
import {
  MEMBER_REPOSITORY,
  type MemberRepository,
} from "./application/ports/member-repository.js"
import { RemoveMember } from "./application/remove-member.js"
import { TransferOwnership } from "./application/transfer-ownership.js"
import { UnlinkMemberPlayer } from "./application/unlink-member-player.js"
import { DrizzleMemberRepository } from "./infrastructure/drizzle-member-repository.js"
import { MemberPresenter } from "./presentation/member-presenter.js"
import { MembersController } from "./presentation/members.controller.js"

const providers: Provider[] = [
  {
    provide: MEMBER_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleMemberRepository(db),
  },
  MemberPresenter,
  {
    provide: ListMembers,
    inject: [MEMBER_REPOSITORY],
    useFactory: (members: MemberRepository) => new ListMembers(members),
  },
  {
    provide: ChangeMemberRole,
    inject: [MEMBER_REPOSITORY],
    useFactory: (members: MemberRepository) => new ChangeMemberRole(members),
  },
  {
    provide: RemoveMember,
    inject: [MEMBER_REPOSITORY],
    useFactory: (members: MemberRepository) => new RemoveMember(members),
  },
  {
    provide: UnlinkMemberPlayer,
    inject: [MEMBER_REPOSITORY],
    useFactory: (members: MemberRepository) => new UnlinkMemberPlayer(members),
  },
  {
    provide: TransferOwnership,
    inject: [MEMBER_REPOSITORY],
    useFactory: (members: MemberRepository) => new TransferOwnership(members),
  },
]

@Module({ controllers: [MembersController], providers })
export class MembersModule {}
