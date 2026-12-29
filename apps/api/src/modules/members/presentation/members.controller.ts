import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from "@nestjs/common"
import {
  transferOwnershipRequestSchema,
  updateMemberRequestSchema,
  type Member,
  type MemberList,
  type TransferOwnershipRequest,
  type UpdateMemberRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ChangeMemberRole } from "../application/change-member-role.js"
import { ListMembers } from "../application/list-members.js"
import type { MemberActionRef } from "../application/ports/member-repository.js"
import { RemoveMember } from "../application/remove-member.js"
import { TransferOwnership } from "../application/transfer-ownership.js"
import { UnlinkMemberPlayer } from "../application/unlink-member-player.js"
import { MemberPresenter } from "./member-presenter.js"

@Controller("groups/:slug")
export class MembersController {
  constructor(
    private readonly listMembers: ListMembers,
    private readonly changeMemberRole: ChangeMemberRole,
    private readonly removeMember: RemoveMember,
    private readonly unlinkMemberPlayer: UnlinkMemberPlayer,
    private readonly transferOwnership: TransferOwnership,
    private readonly presenter: MemberPresenter
  ) {}

  @Get("members")
  @RequireGroupRole("player")
  async list(@CurrentGroup() { groupId }: GroupAccess): Promise<MemberList> {
    return this.presenter.many(await this.listMembers.execute(groupId))
  }

  @Patch("members/:id")
  @RequireGroupRole("admin")
  async changeRole(
    @CurrentGroup() group: GroupAccess,
    @Param("id", UuidParamPipe) targetId: string,
    @Body(new ZodValidationPipe(updateMemberRequestSchema))
    { role }: UpdateMemberRequest
  ): Promise<Member> {
    const ref = actionOf(group, targetId)
    return this.presenter.one(await this.changeMemberRole.execute(ref, role))
  }

  @Delete("members/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireGroupRole("admin")
  async remove(
    @CurrentGroup() group: GroupAccess,
    @Param("id", UuidParamPipe) targetId: string
  ): Promise<void> {
    await this.removeMember.execute(actionOf(group, targetId))
  }

  @Delete("members/:id/player")
  @RequireGroupRole("admin")
  async unlinkPlayer(
    @CurrentGroup() group: GroupAccess,
    @Param("id", UuidParamPipe) targetId: string
  ): Promise<Member> {
    const ref = actionOf(group, targetId)
    return this.presenter.one(await this.unlinkMemberPlayer.execute(ref))
  }

  @Post("ownership-transfer")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("owner")
  async transfer(
    @CurrentGroup() group: GroupAccess,
    @Body(new ZodValidationPipe(transferOwnershipRequestSchema))
    { memberId }: TransferOwnershipRequest
  ): Promise<Member> {
    const ref = actionOf(group, new UuidParamPipe().transform(memberId))
    return this.presenter.one(await this.transferOwnership.execute(ref))
  }
}

function actionOf(
  { groupId, memberId }: GroupAccess,
  targetId: string
): MemberActionRef {
  return { groupId, actorId: memberId, targetId }
}
