import { Global, Module, type Provider } from "@nestjs/common"
import type { FeatureFlagKey } from "@meujogo/shared"
import { DATABASE, type Database } from "../../db/database.js"
import { FEATURE_FLAGS, type FeatureFlags } from "../../kernel/feature-flags.js"
import { AUTHORIZE_GROUP_MEMBER } from "../../kernel/group-access.js"
import { IMAGE_STORE, type ImageStore } from "../../kernel/image-store.js"
import { AuthorizeGroupMember } from "./application/authorize-group-member.js"
import { ChangeGroupEmblem } from "./application/change-group-emblem.js"
import { CreateGroup } from "./application/create-group.js"
import { GetGroupLimit } from "./application/get-group-limit.js"
import { GetGroupSettings } from "./application/get-group-settings.js"
import { GetGroup } from "./application/get-group.js"
import { JoinProWaitlist } from "./application/join-pro-waitlist.js"
import { ListMyGroups } from "./application/list-my-groups.js"
import {
  ACCOUNT_PLAN_REPOSITORY,
  type AccountPlanRepository,
} from "./application/ports/account-plan-repository.js"
import {
  GROUP_IDENTITY_REPOSITORY,
  type GroupIdentityRepository,
} from "./application/ports/group-identity-repository.js"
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
import { RemoveGroupEmblem } from "./application/remove-group-emblem.js"
import { UpdateGroupIdentity } from "./application/update-group-identity.js"
import { UpdateGroupSettings } from "./application/update-group-settings.js"
import { DrizzleAccountPlanRepository } from "./infrastructure/drizzle-account-plan-repository.js"
import { DrizzleGroupIdentityRepository } from "./infrastructure/drizzle-group-identity-repository.js"
import { DrizzleGroupMembershipReader } from "./infrastructure/drizzle-group-membership-reader.js"
import { DrizzleGroupRepository } from "./infrastructure/drizzle-group-repository.js"
import { DrizzleGroupSettingsRepository } from "./infrastructure/drizzle-group-settings-repository.js"
import { GroupIdentityController } from "./presentation/group-identity.controller.js"
import { GroupLimitController } from "./presentation/group-limit.controller.js"
import { GroupPresenter } from "./presentation/group-presenter.js"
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
    inject: [GROUP_REPOSITORY, FEATURE_FLAGS],
    useFactory: (
      groups: GroupRepository,
      flags: FeatureFlags<FeatureFlagKey>
    ) => new GetGroup(groups, flags),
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
    provide: GROUP_IDENTITY_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleGroupIdentityRepository(db),
  },
  {
    provide: UpdateGroupIdentity,
    inject: [GROUP_IDENTITY_REPOSITORY],
    useFactory: (identities: GroupIdentityRepository) =>
      new UpdateGroupIdentity(identities),
  },
  {
    provide: ChangeGroupEmblem,
    inject: [GROUP_IDENTITY_REPOSITORY, IMAGE_STORE],
    useFactory: (identities: GroupIdentityRepository, images: ImageStore) =>
      new ChangeGroupEmblem(identities, images),
  },
  {
    provide: RemoveGroupEmblem,
    inject: [GROUP_IDENTITY_REPOSITORY, IMAGE_STORE],
    useFactory: (identities: GroupIdentityRepository, images: ImageStore) =>
      new RemoveGroupEmblem(identities, images),
  },
  {
    provide: ACCOUNT_PLAN_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzleAccountPlanRepository(db),
  },
  {
    provide: GetGroupLimit,
    inject: [ACCOUNT_PLAN_REPOSITORY],
    useFactory: (plans: AccountPlanRepository) => new GetGroupLimit(plans),
  },
  {
    provide: JoinProWaitlist,
    inject: [ACCOUNT_PLAN_REPOSITORY],
    useFactory: (plans: AccountPlanRepository) => new JoinProWaitlist(plans),
  },
  GroupPresenter,
  {
    provide: AUTHORIZE_GROUP_MEMBER,
    inject: [GROUP_MEMBERSHIP_READER],
    useFactory: (memberships: GroupMembershipReader) =>
      new AuthorizeGroupMember(memberships),
  },
]

@Global()
@Module({
  controllers: [
    GroupsController,
    GroupIdentityController,
    GroupLimitController,
    GroupSettingsController,
  ],
  providers,
  exports: [AUTHORIZE_GROUP_MEMBER],
})
export class GroupsModule {}
