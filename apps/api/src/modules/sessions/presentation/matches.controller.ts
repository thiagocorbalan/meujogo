import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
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
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { FinishMatch } from "../application/finish-match.js"
import { GetMatch } from "../application/get-match.js"
import { PauseMatch } from "../application/pause-match.js"
import type { MatchRef } from "../application/ports/match-store.js"
import { RecordEvent } from "../application/record-event.js"
import { ResumeMatch } from "../application/resume-match.js"
import { SetAssist } from "../application/set-assist.js"
import { StartMatch } from "../application/start-match.js"
import { throwAsInvalidMatchField } from "./match-refusals.js"
import { toMatchResponse } from "./match-response.js"

@Controller("groups/:slug/sessions/:sessionId/matches")
export class MatchesController {
  constructor(
    private readonly startMatch: StartMatch,
    private readonly getMatch: GetMatch,
    private readonly pauseMatch: PauseMatch,
    private readonly resumeMatch: ResumeMatch,
    private readonly finishMatch: FinishMatch,
    private readonly recordEvent: RecordEvent,
    private readonly setAssist: SetAssist,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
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
    return this.show(ref, user)
  }

  @Get(":matchId")
  @RequireGroupRole("player")
  get(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string
  ): Promise<MatchResponse> {
    return this.show({ groupId, sessionId, matchId }, user)
  }

  @Post(":matchId/pause")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async pause(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(pauseRequestSchema)) request: PauseRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.pauseMatch.execute(ref, request).catch(throwAsInvalidMatchField)
    return this.show(ref, user)
  }

  @Post(":matchId/resume")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async resume(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(resumeRequestSchema)) request: ResumeRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.resumeMatch.execute(ref, request).catch(throwAsInvalidMatchField)
    return this.show(ref, user)
  }

  @Post(":matchId/finish")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async finish(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.finishMatch.execute({ ...ref, role })
    return this.show(ref, user)
  }

  /** 200 and not 201: a repeated request creates nothing, and has the same answer. */
  @Post(":matchId/events")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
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
    return this.show(ref, user)
  }

  @Put(":matchId/events/:eventId/assist")
  @RequireGroupRole("moderator")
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
    return this.show(ref, user)
  }

  private async show(
    ref: MatchRef,
    { id: userId }: AuthenticatedUser
  ): Promise<MatchResponse> {
    const view = await this.getMatch.execute(ref)
    return toMatchResponse(view, { userId, images: this.images })
  }
}
