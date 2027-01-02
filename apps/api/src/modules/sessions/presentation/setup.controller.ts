import { Body, Controller, Param, Put } from "@nestjs/common"
import {
  saveSetupRequestSchema,
  type SaveSetupRequest,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { SaveSetup } from "../application/save-setup.js"
import { SessionPresenter } from "./session-presenter.js"
import { throwAsInvalidField } from "./setup-refusals.js"

@Controller("groups/:slug/sessions/:sessionId")
export class SetupController {
  constructor(
    private readonly saveSetup: SaveSetup,
    private readonly presenter: SessionPresenter
  ) {}

  @Put("setup")
  @RequireGroupRole("moderator")
  async save(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @Body(new ZodValidationPipe(saveSetupRequestSchema))
    { vests, goalkeepers, firstMatch, matchFormat }: SaveSetupRequest
  ): Promise<SessionResponse> {
    const session = await this.saveSetup
      .execute({
        groupId,
        sessionId,
        role,
        vests,
        goalkeepers: goalkeepers.map(
          ({ slot, playerId, replacementPlayerId }) => ({
            slot,
            playerId,
            replacementId: replacementPlayerId,
          })
        ),
        firstMatch,
        matchFormat,
      })
      .catch(throwAsInvalidField)
    return this.presenter.show(session, { groupId, userId })
  }
}
