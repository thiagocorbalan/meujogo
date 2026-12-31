import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common"
import {
  correctEventRequestSchema,
  lateGoalRequestSchema,
  undoEventQuerySchema,
  type CorrectEventRequest,
  type LateGoalRequest,
  type Match as MatchResponse,
  type UndoEventQuery,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { RequireSenderWithGroupRole } from "../../../http/require-sender-with-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { AddLateGoal } from "../application/add-late-goal.js"
import { CorrectEvent } from "../application/correct-event.js"
import { DeleteEvent } from "../application/delete-event.js"
import { UndoEvent } from "../application/undo-event.js"
import { MatchPresenter } from "./match-presenter.js"
import { throwAsInvalidEventField } from "./match-refusals.js"

@Controller("groups/:slug/sessions/:sessionId/matches/:matchId/events")
export class MatchCorrectionsController {
  constructor(
    private readonly undoEvent: UndoEvent,
    private readonly correctEvent: CorrectEvent,
    private readonly deleteEvent: DeleteEvent,
    private readonly addLateGoal: AddLateGoal,
    private readonly presenter: MatchPresenter
  ) {}

  /** Above `:eventId`, which would take `last` for an event. */
  @Delete("last")
  @RequireSenderWithGroupRole("moderator")
  async undo(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Query(new ZodValidationPipe(undoEventQuerySchema))
    { clientEventId: eventId }: UndoEventQuery
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.undoEvent.execute({ ...ref, eventId, userId: user.id })
    return this.presenter.show(ref, user)
  }

  /** 200 and not 201: a repeated request creates nothing, and has the same answer. */
  @Post("late")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async addLate(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(lateGoalRequestSchema))
    { isOwnGoal, minuteS, ...goal }: LateGoalRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    const type = isOwnGoal ? "own_goal" : "goal"
    await this.addLateGoal
      .execute(
        { ...ref, userId: user.id },
        { ...goal, type, minuteS: minuteS ?? null }
      )
      .catch(throwAsInvalidEventField)
    return this.presenter.show(ref, user)
  }

  @Patch(":eventId")
  @RequireGroupRole("admin")
  async correct(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Param("eventId", UuidParamPipe) eventId: string,
    @Body(new ZodValidationPipe(correctEventRequestSchema))
    corrected: CorrectEventRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.correctEvent
      .execute({ ...ref, eventId, userId: user.id }, corrected)
      .catch(throwAsInvalidEventField)
    return this.presenter.show(ref, user)
  }

  @Delete(":eventId")
  @RequireGroupRole("admin")
  async delete(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Param("eventId", UuidParamPipe) eventId: string
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.deleteEvent
      .execute({ ...ref, eventId, userId: user.id })
      .catch(throwAsInvalidEventField)
    return this.presenter.show(ref, user)
  }
}
