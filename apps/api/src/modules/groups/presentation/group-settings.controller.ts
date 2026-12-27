import { Body, Controller, Get, Patch } from "@nestjs/common"
import {
  groupSettingsSchema,
  updateGroupSettingsRequestSchema,
  type GroupSettings,
  type UpdateGroupSettingsRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { GetGroupSettings } from "../application/get-group-settings.js"
import { UpdateGroupSettings } from "../application/update-group-settings.js"

@Controller("groups/:slug/settings")
export class GroupSettingsController {
  constructor(
    private readonly getGroupSettings: GetGroupSettings,
    private readonly updateGroupSettings: UpdateGroupSettings
  ) {}

  @Get()
  @RequireGroupRole("player")
  async read(@CurrentGroup() { groupId }: GroupAccess): Promise<GroupSettings> {
    return groupSettingsSchema.parse(
      await this.getGroupSettings.execute(groupId)
    )
  }

  @Patch()
  @RequireGroupRole("admin")
  async update(
    @CurrentGroup() { groupId }: GroupAccess,
    @Body(new ZodValidationPipe(updateGroupSettingsRequestSchema))
    changes: UpdateGroupSettingsRequest
  ): Promise<GroupSettings> {
    return groupSettingsSchema.parse(
      await this.updateGroupSettings.execute({ groupId, changes })
    )
  }
}
