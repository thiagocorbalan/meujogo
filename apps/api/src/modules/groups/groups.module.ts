import { Global, Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { AuthorizeGroupMember } from "./application/authorize-group-member.js"
import { CreateGroup } from "./application/create-group.js"
import { GetGroupSettings } from "./application/get-group-settings.js"
import { GetGroup } from "./application/get-group.js"
import { ListMyGroups } from "./application/list-my-groups.js"
import {
  GROUP_MEMBERSHIP_READER,
  type GroupMembershipReader,
} from "./application/ports/group-membership-reader.js"
import {
  GROUP_REPOSITORY,
  type GroupRepository,
} from "./application/ports/group-repository.js"
import {
  GROUP_SETTINGS_REPOSITORY,
  type GroupSettingsRepository,
} from "./application/ports/group-settings-repository.js"
import { UpdateGroupSettings } from "./application/update-group-settings.js"
import { DrizzleGroupMembershipReader } from "./infrastructure/drizzle-group-membership-reader.js"
import { DrizzleGroupRepository } from "./infrastructure/drizzle-group-repository.js"
import { DrizzleGroupSettingsRepository } from "./infrastructure/drizzle-group-settings-repository.js"
import { GroupSettingsController } from "./presentation/group-settings.controller.js"
import { GroupsController } from "./presentation/groups.controller.js"

const providers: Provider[] = [
  {
    provide: GROUP_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGroupRepository(db),
  },
  {
    provide: GROUP_MEMBERSHIP_READER,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGroupMembershipReader(db),
  },
  {
    provide: CreateGroup,
    inject: [GROUP_REPOSITORY],
    useFactory: (groups: GroupRepository) =>
      new CreateGroup(groups, () => new Date()),
  },
  {
    provide: ListMyGroups,
    inject: [GROUP_REPOSITORY],
    useFactory: (groups: GroupRepository) => new ListMyGroups(groups),
  },
  {
    provide: GetGroup,
    inject: [GROUP_REPOSITORY],
    useFactory: (groups: GroupRepository) => new GetGroup(groups),
  },
  {
    provide: GROUP_SETTINGS_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGroupSettingsRepository(db),
  },
  {
    provide: GetGroupSettings,
    inject: [GROUP_SETTINGS_REPOSITORY],
    useFactory: (settings: GroupSettingsRepository) =>
      new GetGroupSettings(settings),
  },
  {
    provide: UpdateGroupSettings,
    inject: [GROUP_SETTINGS_REPOSITORY],
    useFactory: (settings: GroupSettingsRepository) =>
      new UpdateGroupSettings(settings),
  },
  {
    provide: AUTHORIZE_GROUP_MEMBER,
    inject: [GROUP_MEMBERSHIP_READER],
    useFactory: (memberships: GroupMembershipReader) =>
      new AuthorizeGroupMember(memberships),
  },
]

@Global()
@Module({
  controllers: [GroupsController, GroupSettingsController],
  providers,
  exports: [AUTHORIZE_GROUP_MEMBER],
})
export class GroupsModule {}
