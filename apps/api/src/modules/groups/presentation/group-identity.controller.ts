import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Patch,
  Put,
} from "@nestjs/common"
import {
  groupEmblemSchema,
  updateGroupIdentityRequestSchema,
  type GroupEmblem,
  type GroupSummary,
  type UpdateGroupIdentityRequest,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { ReceiveImage, UploadedImage } from "../../../http/image-upload.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ChangeGroupEmblem } from "../application/change-group-emblem.js"
import { RemoveGroupEmblem } from "../application/remove-group-emblem.js"
import { UpdateGroupIdentity } from "../application/update-group-identity.js"
import { GroupPresenter } from "./group-presenter.js"

@Controller("groups/:slug")
export class GroupIdentityController {
  constructor(
    private readonly updateGroupIdentity: UpdateGroupIdentity,
    private readonly changeGroupEmblem: ChangeGroupEmblem,
    private readonly removeGroupEmblem: RemoveGroupEmblem,
    private readonly presenter: GroupPresenter
  ) {}

  @Patch("identity")
  @RequireGroupRole("admin")
  async update(
    @CurrentGroup() group: GroupAccess,
    @Body(new ZodValidationPipe(updateGroupIdentityRequestSchema))
    changes: UpdateGroupIdentityRequest
  ): Promise<GroupSummary> {
    return this.presenter.summary(
      await this.updateGroupIdentity.execute(group, changes)
    )
  }

  @Put("emblem")
  @RequireGroupRole("admin")
  @ReceiveImage()
  async changeEmblem(
    @CurrentGroup() group: GroupAccess,
    @UploadedImage() content: Uint8Array
  ): Promise<GroupEmblem> {
    return groupEmblemSchema.parse({
      emblemUrl: await this.changeGroupEmblem.execute(group, content),
    })
  }

  @Delete("emblem")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireGroupRole("admin")
  async removeEmblem(@CurrentGroup() group: GroupAccess): Promise<void> {
    await this.removeGroupEmblem.execute(group)
  }
}
