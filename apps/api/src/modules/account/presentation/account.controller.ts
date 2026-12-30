import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Req,
  Res,
  UseFilters,
  UseGuards,
} from "@nestjs/common"
import {
  accountSchema,
  deleteAccountRequestSchema,
  type Account,
  type DeleteAccountRequest,
} from "@meujogo/shared"
import type { IncomingMessage, ServerResponse } from "node:http"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { DomainErrorFilter } from "../../../http/domain-error.filter.js"
import { OptionalBody } from "../../../http/optional-body.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"
import { toWebHeaders } from "../../../http/web-headers.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import {
  FORGET_SESSION,
  type ForgetSession,
} from "../../../kernel/forget-session.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { DeleteAccount } from "../application/delete-account.js"
import { GetAccount } from "../application/get-account.js"
import { ACCOUNT_ERROR_RESPONSES } from "./account-error-responses.js"

@Controller("me")
@UseGuards(SessionGuard)
// `session_in_progress` has another text here than in the routes of a session.
@UseFilters(new DomainErrorFilter(ACCOUNT_ERROR_RESPONSES))
export class AccountController {
  constructor(
    private readonly getAccount: GetAccount,
    private readonly deleteAccount: DeleteAccount,
    @Inject(IMAGE_STORE) private readonly images: Pick<ImageStore, "urlOf">,
    @Inject(FORGET_SESSION) private readonly forgetSession: ForgetSession
  ) {}

  @Get("account")
  async read(@CurrentUser() { id }: AuthenticatedUser): Promise<Account> {
    const { players, ...account } = await this.getAccount.execute(id)
    return accountSchema.parse({
      ...account,
      players: players.map(({ group, player }) => ({
        group,
        player: {
          ...player,
          avatarUrl: player.avatarKey && this.images.urlOf(player.avatarKey),
        },
      })),
    })
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(
    @CurrentUser() { id }: AuthenticatedUser,
    @OptionalBody(new ZodValidationPipe(deleteAccountRequestSchema.optional()))
    confirmed: DeleteAccountRequest | undefined,
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse
  ): Promise<void> {
    await this.deleteAccount.execute(id, confirmed)
    const cookies = await this.forgetSession.execute(toWebHeaders(request))
    response.setHeader("Set-Cookie", cookies)
  }
}
