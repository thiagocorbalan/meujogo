import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from "@nestjs/common"
import {
  joinRequestAnswerSchema,
  type GroupJoinRequests,
  type JoinRequestAnswer,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ApproveJoinRequest } from "../application/approve-join-request.js"
import { DeclineJoinRequest } from "../application/decline-join-request.js"
import { ListGroupJoinRequests } from "../application/list-group-join-requests.js"
import type { AnswerRef } from "../application/ports/join-request-repository.js"
import { JoinRequestPresenter } from "./join-request-presenter.js"

@Controller("groups/:slug/join-requests")
export class GroupJoinRequestsController {
  constructor(
    private readonly listGroupJoinRequests: ListGroupJoinRequests,
    private readonly approveJoinRequest: ApproveJoinRequest,
    private readonly declineJoinRequest: DeclineJoinRequest,
    private readonly presenter: JoinRequestPresenter
  ) {}

  @Get()
  @RequireGroupRole("admin")
  async list(
    @CurrentGroup() { groupId }: GroupAccess
  ): Promise<GroupJoinRequests> {
    return this.presenter.ofGroup(
      await this.listGroupJoinRequests.execute(groupId)
    )
  }

  @Post(":id/approve")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async approve(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", UuidParamPipe) requestId: string
  ): Promise<JoinRequestAnswer> {
    await this.approveJoinRequest.execute(answerOf(group, user, requestId))
    return joinRequestAnswerSchema.parse({ status: "active" })
  }

  @Post(":id/decline")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async decline(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", UuidParamPipe) requestId: string
  ): Promise<JoinRequestAnswer> {
    await this.declineJoinRequest.execute(answerOf(group, user, requestId))
    return joinRequestAnswerSchema.parse({ status: "declined" })
  }
}

function answerOf(
  { groupId, memberId }: GroupAccess,
  { id: userId }: AuthenticatedUser,
  requestId: string
): AnswerRef {
  return { groupId, memberId, userId, requestId }
}
