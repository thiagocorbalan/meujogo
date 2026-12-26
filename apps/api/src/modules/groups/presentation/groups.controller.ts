import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common"
import {
  createGroupRequestSchema,
  groupDetailSchema,
  groupListSchema,
  groupSummarySchema,
  type CreateGroupRequest,
  type GroupDetail,
  type GroupList,
  type GroupSummary,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { CreateGroup } from "../application/create-group.js"
import { GetGroup } from "../application/get-group.js"
import { ListMyGroups } from "../application/list-my-groups.js"

@Controller("groups")
export class GroupsController {
  constructor(
    private readonly createGroup: CreateGroup,
    private readonly listMyGroups: ListMyGroups,
    private readonly getGroup: GetGroup
  ) {}

  @Post()
  @UseGuards(SessionGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGroupRequestSchema))
    { name }: CreateGroupRequest
  ): Promise<GroupSummary> {
    return groupSummarySchema.parse(
      await this.createGroup.execute({ name, ownerId: user.id })
    )
  }

  @Get()
  @UseGuards(SessionGuard)
  async list(@CurrentUser() user: AuthenticatedUser): Promise<GroupList> {
    return groupListSchema.parse({
      groups: await this.listMyGroups.execute(user.id),
    })
  }

  @Get(":slug")
  @RequireGroupRole("player")
  async detail(@CurrentGroup() access: GroupAccess): Promise<GroupDetail> {
    return groupDetailSchema.parse(await this.getGroup.execute(access))
  }
}
