import { Controller, Get, UseGuards } from "@nestjs/common"
import { meSchema, type Me } from "@meujogo/shared"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"

@Controller("me")
export class MeController {
  @Get()
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: AuthenticatedUser): Me {
    return meSchema.parse(user)
  }
}
