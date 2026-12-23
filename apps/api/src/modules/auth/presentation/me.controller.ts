import { Controller, Get, UseGuards } from "@nestjs/common"
import { meSchema, type Me } from "@meujogo/shared"
import type { AuthenticatedUser } from "../domain/authenticated-user.js"
import { CurrentUser } from "./current-user.decorator.js"
import { SessionGuard } from "./session.guard.js"

@Controller("me")
export class MeController {
  @Get()
  @UseGuards(SessionGuard)
  me(@CurrentUser() user: AuthenticatedUser): Me {
    return meSchema.parse(user)
  }
}
