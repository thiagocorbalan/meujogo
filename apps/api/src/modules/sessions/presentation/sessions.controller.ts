import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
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
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { CancelSession } from "../application/cancel-session.js"
import { CreateSession } from "../application/create-session.js"
import { GetCurrentSession } from "../application/get-current-session.js"
import { GetSessionTeams } from "../application/get-session-teams.js"
import { GetSession } from "../application/get-session.js"
import type { Session } from "../domain/session.js"
import { toSessionResponse } from "./session-response.js"

@Controller("groups/:slug/sessions")
export class SessionsController {
  constructor(
    private readonly getCurrentSession: GetCurrentSession,
    private readonly createSession: CreateSession,
    private readonly getSession: GetSession,
    private readonly cancelSession: CancelSession,
    private readonly getSessionTeams: GetSessionTeams,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
  ) {}

  @Get("current")
  @RequireGroupRole("player")
  async current(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser
  ): Promise<CurrentSessionResponse> {
    const { session, suggestedStartsAt, newSession } =
      await this.getCurrentSession.execute(groupId)
    return currentSessionResponseSchema.parse({
      session: session && (await this.show(session, groupId, user)),
      suggestedStartsAt: suggestedStartsAt?.toISOString() ?? null,
      newSession,
    })
  }

  @Post()
  @RequireGroupRole("moderator")
  async create(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSessionRequestSchema))
    { startsAt, venueId, confirmSameDay }: CreateSessionRequest
  ): Promise<SessionResponse> {
    const session = await this.createSession.execute({
      groupId,
      venueId,
      startsAt: new Date(startsAt),
      confirmSameDay,
    })
    return this.show(session, groupId, user)
  }

  @Get(":sessionId")
  @RequireGroupRole("player")
  async get(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    const session = await this.getSession.execute({ groupId, sessionId })
    return this.show(session, groupId, user)
  }

  @Post(":sessionId/cancel")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async cancel(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    const session = await this.cancelSession.execute({ groupId, sessionId })
    return this.show(session, groupId, user)
  }

  private async show(
    session: Session,
    groupId: string,
    { id: userId }: AuthenticatedUser
  ): Promise<SessionResponse> {
    const teams = await this.getSessionTeams.execute({
      groupId,
      sessionId: session.id,
    })
    return toSessionResponse(session, teams, { userId, images: this.images })
  }
}
