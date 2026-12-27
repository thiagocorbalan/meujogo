import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common"
import {
  joinGroupRequestSchema,
  joinGroupResultSchema,
  type InvitedGroup,
  type InviteOptions,
  type JoinGroupRequest,
  type JoinGroupResult,
} from "@meujogo/shared"
import { Throttle, seconds } from "@nestjs/throttler"
import { AccountThrottlerGuard } from "../../../http/account-throttler.guard.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { GetInviteOptions } from "../application/get-invite-options.js"
import { GetInvitedGroup } from "../application/get-invited-group.js"
import { JoinGroup } from "../application/join-group.js"
import { InvitePresenter } from "./invite-presenter.js"

/** `options` and `join` of one account, together. */
export const INVITE_ACCOUNT_LIMIT = { ttl: seconds(60), limit: 60 }

@Controller("invites/:token")
@Throttle({ default: INVITE_ACCOUNT_LIMIT })
export class InvitesController {
  constructor(
    private readonly getInvitedGroup: GetInvitedGroup,
    private readonly getInviteOptions: GetInviteOptions,
    private readonly joinGroup: JoinGroup,
    private readonly presenter: InvitePresenter
  ) {}

  @Get()
  async group(@Param("token") token: string): Promise<InvitedGroup> {
    return this.presenter.group(await this.getInvitedGroup.execute(token))
  }

  @Get("options")
  @UseGuards(SessionGuard, AccountThrottlerGuard)
  async options(
    @Param("token") token: string,
    @CurrentUser() { id: userId }: AuthenticatedUser
  ): Promise<InviteOptions> {
    return this.presenter.options(
      await this.getInviteOptions.execute({ token, userId })
    )
  }

  @Post("join")
  @HttpCode(HttpStatus.OK)
  @UseGuards(SessionGuard, AccountThrottlerGuard)
  async join(
    @Param("token") token: string,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Body(new ZodValidationPipe(joinGroupRequestSchema))
    { choice, acceptedRulesVersion }: JoinGroupRequest
  ): Promise<JoinGroupResult> {
    return joinGroupResultSchema.parse(
      await this.joinGroup.execute({
        token,
        userId,
        choice,
        acceptedRulesVersion,
      })
    )
  }
}
