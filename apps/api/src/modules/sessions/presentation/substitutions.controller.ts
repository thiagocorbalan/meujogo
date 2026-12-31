import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from "@nestjs/common"
import {
  changeGoalkeeperRequestSchema,
  substituteBetweenMatchesRequestSchema,
  substituteInMatchRequestSchema,
  type ChangeGoalkeeperRequest,
  type Match as MatchResponse,
  type Session as SessionResponse,
  type SubstituteBetweenMatchesRequest,
  type SubstituteInMatchRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { RequireSenderWithGroupRole } from "../../../http/require-sender-with-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import {
  ChangeLineup,
  type LineupRequest,
} from "../application/change-lineup.js"
import { ChangeNextGoalkeeper } from "../application/change-next-goalkeeper.js"
import { GetSession } from "../application/get-session.js"
import type { SessionRef } from "../application/session-ref.js"
import { SubstituteBetweenMatches } from "../application/substitute-between-matches.js"
import { MatchPresenter } from "./match-presenter.js"
import { throwAsInvalidMatchField } from "./match-refusals.js"
import { SessionPresenter } from "./session-presenter.js"

/** A repeated request changes nothing, so every route answers 200 and not 201. */
@Controller("groups/:slug/sessions/:sessionId")
export class SubstitutionsController {
  constructor(
    private readonly changeLineup: ChangeLineup,
    private readonly substituteBetween: SubstituteBetweenMatches,
    private readonly changeNextGoalkeeper: ChangeNextGoalkeeper,
    private readonly getSession: GetSession,
    private readonly match: MatchPresenter,
    private readonly session: SessionPresenter
  ) {}

  @Post("matches/:matchId/substitutions")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async inMatch(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Param("matchId", UuidParamPipe) matchId: string,
    @Body(new ZodValidationPipe(substituteInMatchRequestSchema))
    request: SubstituteInMatchRequest
  ): Promise<MatchResponse> {
    const ref = { groupId, sessionId, matchId }
    await this.changeLineup
      .execute({ ...ref, userId: user.id }, toLineupRequest(request))
      .catch(throwAsInvalidMatchField)
    return this.match.show(ref, user)
  }

  @Post("substitutions")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("moderator")
  async betweenMatches(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(substituteBetweenMatchesRequestSchema))
    { reason, ...exchange }: SubstituteBetweenMatchesRequest
  ): Promise<SessionResponse> {
    const ref = { groupId, sessionId }
    const kind = reason === "injury" ? "injury" : "permanent"
    await this.substituteBetween.execute(
      { ...ref, userId },
      { ...exchange, kind }
    )
    return this.showSession(ref, userId)
  }

  /** With `match`, in the one that is played. With `nextMatch`, for the one to come. */
  @Post("goalkeeper-changes")
  @HttpCode(HttpStatus.OK)
  @RequireSenderWithGroupRole("moderator")
  async changeGoalkeeper(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(changeGoalkeeperRequestSchema))
    { match, nextMatch, ...change }: ChangeGoalkeeperRequest
  ): Promise<SessionResponse> {
    const ref = { groupId, sessionId }
    await this.changeGoalkeeperIn(
      { ...ref, userId },
      { match, nextMatch, change }
    ).catch(throwAsInvalidMatchField)
    return this.showSession(ref, userId)
  }

  private async changeGoalkeeperIn(
    ref: SessionRef & { readonly userId: string },
    {
      match,
      nextMatch,
      change,
    }: Pick<ChangeGoalkeeperRequest, "match" | "nextMatch"> & {
      readonly change: Omit<ChangeGoalkeeperRequest, "match" | "nextMatch">
    }
  ): Promise<void> {
    if (nextMatch) {
      return this.changeNextGoalkeeper.execute(ref, { ...change, nextMatch })
    }
    if (!match) throw new Error("The schema asks for one of the matches")
    const { id: matchId, ...seen } = match
    const request = { type: "goalkeeper_change", ...change, ...seen } as const
    return this.changeLineup.execute({ ...ref, matchId }, request)
  }

  private async showSession(
    ref: SessionRef,
    userId: string
  ): Promise<SessionResponse> {
    const session = await this.getSession.execute(ref)
    return this.session.present(session, userId)
  }
}

function toLineupRequest({
  reason,
  type,
  inPlayerId,
  ...exchange
}: SubstituteInMatchRequest): LineupRequest {
  if (reason === "injury") return { ...exchange, inPlayerId, type: "injury" }
  if (inPlayerId === undefined) throw new Error("The schema asks who enters")
  const isTemporary = type === "temporary"
  return { ...exchange, inPlayerId, reason, isTemporary, type: "substitution" }
}
