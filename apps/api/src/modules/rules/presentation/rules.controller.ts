import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from "@nestjs/common"
import {
  markGroupRulesSeenRequestSchema,
  saveGroupRulesRequestSchema,
  type GroupRules,
  type MarkGroupRulesSeenRequest,
  type SaveGroupRulesRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import {
  GetGroupRules,
  type GroupRulesView,
} from "../application/get-group-rules.js"
import { MarkGroupRulesSeen } from "../application/mark-group-rules-seen.js"
import { SaveGroupRules } from "../application/save-group-rules.js"

@Controller("groups/:slug/rules")
export class RulesController {
  constructor(
    private readonly getGroupRules: GetGroupRules,
    private readonly saveGroupRules: SaveGroupRules,
    private readonly markGroupRulesSeen: MarkGroupRulesSeen
  ) {}

  @Get()
  @RequireGroupRole("player")
  async read(@CurrentGroup() group: GroupAccess): Promise<GroupRules> {
    return toResponse(await this.getGroupRules.execute(group))
  }

  @Put()
  @RequireGroupRole("admin")
  async save(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(saveGroupRulesRequestSchema))
    { contentMd }: SaveGroupRulesRequest
  ): Promise<GroupRules> {
    const { groupId, memberId } = group
    const editor = { groupId, memberId, userId: user.id }
    return toResponse(await this.saveGroupRules.execute(editor, contentMd))
  }

  @Post("seen")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireGroupRole("player")
  async markSeen(
    @CurrentGroup() group: GroupAccess,
    @Body(new ZodValidationPipe(markGroupRulesSeenRequestSchema))
    { version }: MarkGroupRulesSeenRequest
  ): Promise<void> {
    await this.markGroupRulesSeen.execute(group, version)
  }
}

function toResponse({ rules, hasUnseenVersion }: GroupRulesView): GroupRules {
  return {
    rules: rules && {
      contentMd: rules.contentMd,
      version: rules.version,
      updatedAt: rules.updatedAt.toISOString(),
    },
    hasUnseenVersion,
  }
}
