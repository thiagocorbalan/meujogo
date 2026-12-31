import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from "@nestjs/common"
import {
  pauseRequestSchema,
  recordEventRequestSchema,
  resumeRequestSchema,
  setAssistRequestSchema,
  startMatchRequestSchema,
  type Match as MatchResponse,
  type PauseRequest,
  type RecordEventRequest,
  type ResumeRequest,
  type SetAssistRequest,
  type StartMatchRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { RequireSenderWithGroupRole } from "../../../http/require-sender-with-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ChangeMatchClock } from "../application/change-match-clock.js"
import { FinishMatch } from "../application/finish-match.js"
import { RecordEvent } from "../application/record-event.js"
import { SetAssist } from "../application/set-assist.js"
import { StartMatch } from "../application/start-match.js"
import { MatchPresenter } from "./match-presenter.js"
import { throwAsInvalidMatchField } from "./match-refusals.js"

@Controller("groups/:slug/sessions/:sessionId/matches")
export class MatchesController {
  constructor(
    private readonly startMatch: StartMatch,
    private readonly changeClock: ChangeMatchClock,
    private readonly finishMatch: FinishMatch,
    private readonly recordEvent: RecordEvent,
    private readonly setAssist: SetAssist,
    private readonly presenter: MatchPresenter
  ) {}

  @Post()
  @RequireGroupRole("moderator")
  async start(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(startMatchRequestSchema))
    { teamAId, teamBId }: StartMatchRequest
  ): Promise<MatchResponse> {
    const ref = await this.startMatch
      .execute({ groupId, sessionId, teamAId, teamBId })
      .catch(throwAsInvalidMatchField)
    return this.presenter.show(ref, user)
  }

  @Get(":matchId")
  @RequireGroupRole("player")
  get(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string
  ): Promise<MatchResponse> {
    return this.presenter.show({ groupId, sessionId, matchId }, user)
  }

  @Post(":matchId/pause")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async pause(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(pauseRequestSchema)) request: PauseRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.changeClock
      .execute(ref, { ...request, type: "pause" })
      .catch(throwAsInvalidMatchField)
    return this.presenter.show(ref, user)
  }

  @Post(":matchId/resume")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async resume(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(resumeRequestSchema)) request: ResumeRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.changeClock
      .execute(ref, { ...request, type: "resume" })
      .catch(throwAsInvalidMatchField)
    return this.presenter.show(ref, user)
  }

  @Post(":matchId/finish")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async finish(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.finishMatch.execute({ ...ref, role, userId: user.id })
    return this.presenter.show(ref, user)
  }

  /** 200 and not 201: a repeated request creates nothing, and has the same answer. */
  @Post(":matchId/events")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async record(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(recordEventRequestSchema))
    request: RecordEventRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.recordEvent
      .execute({ ...ref, userId: user.id }, request)
      .catch(throwAsInvalidMatchField)
    return this.presenter.show(ref, user)
  }

  @Put(":matchId/events/:eventId/assist")
  @RequireSenderWithGroupRole("moderator")
  async completeAssist(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Param("eventId", UuidParamPipe) goalEventId: string,
    @Body(new ZodValidationPipe(setAssistRequestSchema))
    { assistPlayerId }: SetAssistRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.setAssist.execute(
      { ...ref, goalEventId, assistPlayerId },
      { userId: user.id, role }
    )
    return this.presenter.show(ref, user)
  }
}
