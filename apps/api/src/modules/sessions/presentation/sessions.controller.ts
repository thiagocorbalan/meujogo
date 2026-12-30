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
  sessionSchema,
  type CreateSessionRequest,
  type CurrentSessionResponse,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { CancelSession } from "../application/cancel-session.js"
import { CreateSession } from "../application/create-session.js"
import { GetCurrentSession } from "../application/get-current-session.js"
import { GetSession } from "../application/get-session.js"
import type { Session } from "../domain/session.js"

@Controller("groups/:slug/sessions")
export class SessionsController {
  constructor(
    private readonly getCurrentSession: GetCurrentSession,
    private readonly createSession: CreateSession,
    private readonly getSession: GetSession,
    private readonly cancelSession: CancelSession
  ) {}

  @Get("current")
  @RequireGroupRole("player")
  async current(
    @CurrentGroup() { groupId }: GroupAccess
  ): Promise<CurrentSessionResponse> {
    const { session, suggestedStartsAt, newSession } =
      await this.getCurrentSession.execute(groupId)
    return currentSessionResponseSchema.parse({
      session: session && toResponse(session),
      suggestedStartsAt: suggestedStartsAt?.toISOString() ?? null,
      newSession,
    })
  }

  @Post()
  @RequireGroupRole("moderator")
  async create(
    @CurrentGroup() { groupId }: GroupAccess,
    @Body(new ZodValidationPipe(createSessionRequestSchema))
    { startsAt, venueId, confirmSameDay }: CreateSessionRequest
  ): Promise<SessionResponse> {
    return toResponse(
      await this.createSession.execute({
        groupId,
        venueId,
        startsAt: new Date(startsAt),
        confirmSameDay,
      })
    )
  }

  @Get(":sessionId")
  @RequireGroupRole("player")
  async get(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    return toResponse(await this.getSession.execute({ groupId, sessionId }))
  }

  @Post(":sessionId/cancel")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async cancel(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<SessionResponse> {
    return toResponse(await this.cancelSession.execute({ groupId, sessionId }))
  }
}

function toResponse(session: Session): SessionResponse {
  return sessionSchema.parse({
    ...session,
    startsAt: session.startsAt.toISOString(),
  })
}
