import { Controller, Get, Param } from "@nestjs/common"
import type { DayRanking } from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { GetDayRanking } from "../application/get-day-ranking.js"
import { SessionPresenter } from "./session-presenter.js"

@Controller("groups/:slug/sessions/:sessionId")
export class DayRankingController {
  constructor(
    private readonly getDayRanking: GetDayRanking,
    private readonly presenter: SessionPresenter
  ) {}

  @Get("ranking")
  @RequireGroupRole("player")
  async ranking(
    @CurrentGroup() { groupId, slug }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<DayRanking> {
    const ranking = await this.getDayRanking.execute({ groupId, sessionId })
    return this.presenter.presentRanking(ranking, { userId, slug, sessionId })
  }
}
