import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from "@nestjs/common"
import {
  closeSessionRequestSchema,
  type CloseSessionRequest,
  type ClosingPreview,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { CloseSession } from "../application/close-session.js"
import { PreviewClosing } from "../application/preview-closing.js"
import { SessionPresenter } from "./session-presenter.js"

@Controller("groups/:slug/sessions/:sessionId")
export class ClosingController {
  constructor(
    private readonly previewClosing: PreviewClosing,
    private readonly closeSession: CloseSession,
    private readonly presenter: SessionPresenter
  ) {}

  @Get("closing-preview")
  @RequireGroupRole("moderator")
  async preview(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<ClosingPreview> {
    const preview = await this.previewClosing.execute({
      groupId,
      sessionId,
      role,
    })
    return this.presenter.presentClosing(preview, userId)
  }

  @Post("close")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async close(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(closeSessionRequestSchema))
    { standings }: CloseSessionRequest
  ): Promise<SessionResponse> {
    const session = await this.closeSession.execute({
      groupId,
      sessionId,
      role,
      standings,
    })
    return this.presenter.show(session, { groupId, userId })
  }
}
