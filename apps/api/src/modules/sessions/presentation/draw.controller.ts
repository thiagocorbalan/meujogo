import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  UseGuards,
} from "@nestjs/common"
import {
  drawPreviewRequestSchema,
  drawPreviewResponseSchema,
  saveDrawRequestSchema,
  type DrawPreviewRequest,
  type DrawPreviewResponse,
  type SaveDrawRequest,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { Throttle } from "@nestjs/throttler"
import { AccountThrottlerGuard } from "../../../http/account-throttler.guard.js"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import type { DrawPreview } from "../application/draw-preview.js"
import { GetSessionTeams } from "../application/get-session-teams.js"
import type { RosterPlayer } from "../application/ports/attendance-roster.js"
import { PreviewDraw } from "../application/preview-draw.js"
import { PreviewLineup } from "../application/preview-lineup.js"
import { ReopenAttendance } from "../application/reopen-attendance.js"
import { SaveDraw } from "../application/save-draw.js"
import type { SessionRef } from "../application/session-ref.js"
import type { Session } from "../domain/session.js"
import { DRAW_PREVIEW_THROTTLE } from "./draw-preview-throttle.js"
import { toPlayerResponse } from "./player-response.js"
import { toSessionResponse } from "./session-response.js"

@Controller("groups/:slug/sessions/:sessionId")
export class DrawController {
  constructor(
    private readonly previewDraw: PreviewDraw,
    private readonly previewLineup: PreviewLineup,
    private readonly saveDraw: SaveDraw,
    private readonly reopenAttendance: ReopenAttendance,
    private readonly getSessionTeams: GetSessionTeams,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
  ) {}

  @Post("draw/preview")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: DRAW_PREVIEW_THROTTLE })
  // Above the role: decorators apply from the bottom up, and the limit counts per account.
  @UseGuards(AccountThrottlerGuard)
  @RequireGroupRole("moderator")
  async preview(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(drawPreviewRequestSchema))
    { keepTeams, mode, teams, queue }: DrawPreviewRequest
  ): Promise<DrawPreviewResponse> {
    const ref = { groupId, sessionId }
    const preview = keepTeams
      ? await this.previewLineup.execute(ref, role, { teams, queue })
      : await this.previewDraw.execute(ref, role, {
          mode,
          previousTeams: teams,
        })
    return this.showPreview(preview, userId)
  }

  @Put("draw")
  @RequireGroupRole("moderator")
  async save(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(saveDrawRequestSchema))
    { teams, queue, attendanceVersion }: SaveDrawRequest
  ): Promise<SessionResponse> {
    const ref = { groupId, sessionId }
    const session = await this.saveDraw.execute({
      ...ref,
      lineup: { teams, queue },
      attendanceVersion,
      changedBy: userId,
    })
    return this.showSession(session, ref, userId)
  }

  @Post("reopen")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async reopen(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    const ref = { groupId, sessionId }
    const session = await this.reopenAttendance.execute({
      ...ref,
      changedBy: userId,
    })
    return this.showSession(session, ref, userId)
  }

  private showPreview(
    { teams, queue, ...preview }: DrawPreview,
    userId: string
  ): DrawPreviewResponse {
    const { images } = this
    const toResponse = (player: RosterPlayer) =>
      toPlayerResponse(player, { userId, images })
    return drawPreviewResponseSchema.parse({
      ...preview,
      teams: teams.map((team) => ({
        ...team,
        players: team.players.map(toResponse),
      })),
      queue: queue.map(toResponse),
    })
  }

  private async showSession(
    session: Session,
    ref: SessionRef,
    userId: string
  ): Promise<SessionResponse> {
    const teams = await this.getSessionTeams.execute(ref)
    return toSessionResponse(session, teams, { userId, images: this.images })
  }
}
