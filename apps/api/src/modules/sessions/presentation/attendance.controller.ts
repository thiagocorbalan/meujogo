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
  attendanceResponseSchema,
  myAnswerRequestSchema,
  promoteRequestSchema,
  setAttendanceRequestSchema,
  type AttendanceResponse,
  type MyAnswerRequest,
  type PromoteRequest,
  type SetAttendanceRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { AnswerMyAttendance } from "../application/answer-my-attendance.js"
import { GetAttendance } from "../application/get-attendance.js"
import { PromoteFromQueue } from "../application/promote-from-queue.js"
import { SetPlayerAttendance } from "../application/set-player-attendance.js"
import { toPlayerResponse } from "./player-response.js"

@Controller("groups/:slug/sessions/:sessionId")
export class AttendanceController {
  constructor(
    private readonly getAttendance: GetAttendance,
    private readonly answerMyAttendance: AnswerMyAttendance,
    private readonly setPlayerAttendance: SetPlayerAttendance,
    private readonly promoteFromQueue: PromoteFromQueue,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
  ) {}

  @Get("attendance")
  @RequireGroupRole("player")
  list(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<AttendanceResponse> {
    return this.show(sessionId, group, user)
  }

  // Before `:playerId`, which would otherwise take it as an id.
  @Put("attendance/me")
  @RequireGroupRole("player")
  async answer(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(myAnswerRequestSchema))
    { answer }: MyAnswerRequest
  ): Promise<AttendanceResponse> {
    await this.answerMyAttendance.execute({
      groupId: group.groupId,
      sessionId,
      userId: user.id,
      role: group.role,
      answer,
    })
    return this.show(sessionId, group, user)
  }

  @Put("attendance/:playerId")
  @RequireGroupRole("moderator")
  async set(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("playerId", UuidParamPipe) playerId: string,
    @Body(new ZodValidationPipe(setAttendanceRequestSchema))
    { status }: SetAttendanceRequest
  ): Promise<AttendanceResponse> {
    await this.setPlayerAttendance.execute({
      groupId: group.groupId,
      sessionId,
      playerId,
      status,
      changedBy: user.id,
    })
    return this.show(sessionId, group, user)
  }

  @Post("queue/promote")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async promote(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(promoteRequestSchema))
    { playerId, teamId }: PromoteRequest
  ): Promise<AttendanceResponse> {
    await this.promoteFromQueue.execute({
      groupId: group.groupId,
      sessionId,
      playerId,
      teamId,
      changedBy: user.id,
    })
    return this.show(sessionId, group, user)
  }

  /** The schema is what keeps the account and the attributes from leaving. */
  private async show(
    sessionId: string,
    { groupId, role }: GroupAccess,
    { id: userId }: AuthenticatedUser
  ): Promise<AttendanceResponse> {
    const { players, me, serverNow, ...view } =
      await this.getAttendance.execute({ groupId, sessionId, userId, role })
    return attendanceResponseSchema.parse({
      ...view,
      players: players.map((player) => ({
        ...player,
        ...toPlayerResponse(player, { userId, images: this.images }),
      })),
      me: me && { ...me, answerDeadline: me.answerDeadline.toISOString() },
      serverNow: serverNow.toISOString(),
    })
  }
}
