import { Controller, Get, UseGuards } from "@nestjs/common"
import type { MyJoinRequests } from "@meujogo/shared"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { ListMyJoinRequests } from "../application/list-my-join-requests.js"
import { JoinRequestPresenter } from "./join-request-presenter.js"

@Controller("me/join-requests")
@UseGuards(SessionGuard)
export class MyJoinRequestsController {
  constructor(
    private readonly listMyJoinRequests: ListMyJoinRequests,
    private readonly presenter: JoinRequestPresenter
  ) {}

  @Get()
  async list(
    @CurrentUser() { id: userId }: AuthenticatedUser
  ): Promise<MyJoinRequests> {
    return this.presenter.mine(await this.listMyJoinRequests.execute(userId))
  }
}
