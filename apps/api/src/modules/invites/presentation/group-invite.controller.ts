import { Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common"
import type { GroupInvite } from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { GetGroupInvite } from "../application/get-group-invite.js"
import { ReplaceGroupInvite } from "../application/replace-group-invite.js"
import { InvitePresenter } from "./invite-presenter.js"

@Controller("groups/:slug/invite")
export class GroupInviteController {
  constructor(
    private readonly getGroupInvite: GetGroupInvite,
    private readonly replaceGroupInvite: ReplaceGroupInvite,
    private readonly presenter: InvitePresenter
  ) {}

  @Get()
  @RequireGroupRole("admin")
  async read(@CurrentGroup() { groupId }: GroupAccess): Promise<GroupInvite> {
    return this.presenter.invite(await this.getGroupInvite.execute(groupId))
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async replace(
    @CurrentGroup() { groupId, memberId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser
  ): Promise<GroupInvite> {
    return this.presenter.invite(
      await this.replaceGroupInvite.execute({ groupId, memberId, userId })
    )
  }
}
