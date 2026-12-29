import { Body, Controller, Get, Patch, UseGuards } from "@nestjs/common"
import {
  meSchema,
  updateMeRequestSchema,
  type Me,
  type UpdateMeRequest,
} from "@meujogo/shared"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import { RenameAccount } from "../application/rename-account.js"

@Controller("me")
@UseGuards(SessionGuard)
export class MeController {
  constructor(private readonly renameAccount: RenameAccount) {}

  @Get()
  me(@CurrentUser() user: AuthenticatedUser): Me {
    return meSchema.parse(user)
  }

  @Patch()
  async rename(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateMeRequestSchema))
    { name }: UpdateMeRequest
  ): Promise<Me> {
    return meSchema.parse(await this.renameAccount.execute({ user, name }))
  }
}
