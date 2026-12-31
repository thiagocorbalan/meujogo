import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common"
import {
  formTeamRequestSchema,
  nextMatchQuerySchema,
  queueTeamRequestSchema,
  rotationRequestSchema,
  tiebreakRequestSchema,
  type FormTeamRequest,
  type Match as MatchResponse,
  type NextMatch as NextMatchResponse,
  type NextMatchQuery,
  type QueueTeamRequest,
  type RotationRequest,
  type TiebreakRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { RequireSenderWithGroupRole } from "../../../http/require-sender-with-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ApplyRotation } from "../application/apply-rotation.js"
import { ChooseQueueTeam } from "../application/choose-queue-team.js"
import { FormTeam } from "../application/form-team.js"
import { SettleTiebreak } from "../application/settle-tiebreak.js"
import { MatchPresenter } from "./match-presenter.js"
import { throwAsInvalidMatchField } from "./match-refusals.js"
import { NextMatchPresenter } from "./next-match-presenter.js"

/** What is chosen between two matches. */
@Controller("groups/:slug/sessions/:sessionId")
export class RotationController {
  constructor(
    private readonly settleTiebreak: SettleTiebreak,
    private readonly chooseQueueTeam: ChooseQueueTeam,
    private readonly applyRotation: ApplyRotation,
    private readonly formTeam: FormTeam,
    private readonly match: MatchPresenter,
    private readonly nextMatch: NextMatchPresenter
  ) {}

  @Get("next-match")
  @RequireGroupRole("player")
  get(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Query(new ZodValidationPipe(nextMatchQuerySchema))
    { teamAId, teamBId }: NextMatchQuery
  ): Promise<NextMatchResponse> {
    const teams = teamAId && teamBId ? { teamAId, teamBId } : undefined
    return this.nextMatch
      .show({ groupId, sessionId }, { userId, role }, teams)
      .catch(throwAsInvalidMatchField)
  }

  @Post("matches/:matchId/tiebreak")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async settle(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(tiebreakRequestSchema)) choice: TiebreakRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.settleTiebreak
      .execute(ref, choice)
      .catch(throwAsInvalidMatchField)
    return this.match.show(ref, user)
  }

  @Put("matches/:matchId/queue-team")
  @RequireGroupRole("moderator")
  async chooseTeam(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(queueTeamRequestSchema))
    { teamId, currentTeamId }: QueueTeamRequest
  ): Promise<NextMatchResponse> {
    await this.chooseQueueTeam
      .execute({ groupId, sessionId, matchId }, { teamId, currentTeamId })
      .catch(throwAsInvalidMatchField)
    return this.nextMatch.show({ groupId, sessionId }, { userId, role })
  }

  @Post("matches/:matchId/rotation")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async rotate(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(rotationRequestSchema))
    { leavingPlayerIds, enteringPlayerIds }: RotationRequest
  ): Promise<NextMatchResponse> {
    await this.applyRotation
      .execute(
        { groupId, sessionId, matchId },
        { leavingPlayerIds, enteringPlayerIds, changedBy: userId }
      )
      .catch(throwAsInvalidMatchField)
    return this.nextMatch.show({ groupId, sessionId }, { userId, role })
  }

  /** 200 and not 201: a repeated request forms nothing, and has the same answer. */
  @Post("teams")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async form(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(formTeamRequestSchema))
    { vest, position, enteringPlayerIds }: FormTeamRequest
  ): Promise<NextMatchResponse> {
    const ref = { groupId, sessionId }
    await this.formTeam.execute(ref, {
      vest,
      position,
      enteringPlayerIds,
      changedBy: userId,
    })
    return this.nextMatch.show(ref, { userId, role })
  }
}
