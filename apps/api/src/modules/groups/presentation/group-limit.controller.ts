import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from "@nestjs/common"
import { groupLimitSchema, type GroupLimit } from "@meujogo/shared"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { SessionGuard } from "../../../http/session.guard.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import { GetGroupLimit } from "../application/get-group-limit.js"
import { JoinProWaitlist } from "../application/join-pro-waitlist.js"

@Controller()
@UseGuards(SessionGuard)
export class GroupLimitController {
  constructor(
    private readonly getGroupLimit: GetGroupLimit,
    private readonly joinProWaitlist: JoinProWaitlist
  ) {}

  @Get("me/group-limit")
  async limit(@CurrentUser() { id }: AuthenticatedUser): Promise<GroupLimit> {
    return groupLimitSchema.parse(await this.getGroupLimit.execute(id))
  }

  @Post("pro-waitlist")
  @HttpCode(HttpStatus.NO_CONTENT)
  async joinWaitlist(@CurrentUser() { id }: AuthenticatedUser): Promise<void> {
    await this.joinProWaitlist.execute(id)
  }
}
