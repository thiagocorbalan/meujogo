import { Body, Controller, Get, Post, UseGuards } from "@nestjs/common"
import {
  createGroupRequestSchema,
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
import { GroupPresenter } from "./group-presenter.js"

@Controller("groups")
export class GroupsController {
  constructor(
    private readonly createGroup: CreateGroup,
    private readonly listMyGroups: ListMyGroups,
    private readonly getGroup: GetGroup,
    private readonly presenter: GroupPresenter
  ) {}

  @Post()
  @UseGuards(SessionGuard)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGroupRequestSchema))
    request: CreateGroupRequest
  ): Promise<GroupSummary> {
    return this.presenter.summary(
      await this.createGroup.execute({ ...request, owner: user })
    )
  }

  @Get()
  @UseGuards(SessionGuard)
  async list(@CurrentUser() user: AuthenticatedUser): Promise<GroupList> {
    return this.presenter.list(await this.listMyGroups.execute(user.id))
  }

  @Get(":slug")
  @RequireGroupRole("player")
  async detail(@CurrentGroup() access: GroupAccess): Promise<GroupDetail> {
    return this.presenter.detail(await this.getGroup.execute(access))
  }
}
