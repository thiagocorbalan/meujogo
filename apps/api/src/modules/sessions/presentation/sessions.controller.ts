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
  createSessionRequestSchema,
  currentSessionResponseSchema,
  type CreateSessionRequest,
  type CurrentSessionResponse,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { CancelSession } from "../application/cancel-session.js"
import { CreateSession } from "../application/create-session.js"
import { GetCurrentSession } from "../application/get-current-session.js"
import { GetSession } from "../application/get-session.js"
import { SessionPresenter } from "./session-presenter.js"

@Controller("groups/:slug/sessions")
export class SessionsController {
  constructor(
    private readonly getCurrentSession: GetCurrentSession,
    private readonly createSession: CreateSession,
    private readonly getSession: GetSession,
    private readonly cancelSession: CancelSession,
    private readonly presenter: SessionPresenter
  ) {}

  @Get("current")
  @RequireGroupRole("player")
  async current(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser
  ): Promise<CurrentSessionResponse> {
    const { session, suggestedStartsAt, newSession } =
      await this.getCurrentSession.execute(groupId)
    return currentSessionResponseSchema.parse({
      session:
        session && (await this.presenter.show(session, { groupId, userId })),
      suggestedStartsAt: suggestedStartsAt?.toISOString() ?? null,
      newSession,
    })
  }

  @Post()
  @RequireGroupRole("moderator")
  async create(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSessionRequestSchema))
    { startsAt, venueId, confirmSameDay }: CreateSessionRequest
  ): Promise<SessionResponse> {
    const session = await this.createSession.execute({
      groupId,
      venueId,
      startsAt: new Date(startsAt),
      confirmSameDay,
    })
    return this.presenter.show(session, { groupId, userId })
  }

  @Get(":sessionId")
  @RequireGroupRole("player")
  async get(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    const session = await this.getSession.execute({ groupId, sessionId })
    return this.presenter.show(session, { groupId, userId })
  }

  @Post(":sessionId/cancel")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async cancel(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    const session = await this.cancelSession.execute({ groupId, sessionId })
    return this.presenter.show(session, { groupId, userId })
  }
}
