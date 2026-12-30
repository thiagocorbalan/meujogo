import { Controller, Param, Put, UseGuards } from "@nestjs/common"
import { Throttle } from "@nestjs/throttler"
import { playerPhotoSchema, type PlayerPhoto } from "@meujogo/shared"
import { AccountThrottlerGuard } from "../../../http/account-throttler.guard.js"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { ReceiveImage, UploadedImage } from "../../../http/image-upload.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ChangePlayerPhoto } from "../application/change-player-photo.js"
import { PLAYER_CHANGE_THROTTLE } from "./player-change-throttle.js"

@Controller("groups/:slug/players/:id/photo")
export class PlayerPhotosController {
  constructor(private readonly changePlayerPhoto: ChangePlayerPhoto) {}

  @Put()
  @Throttle({ default: PLAYER_CHANGE_THROTTLE })
  // Above the role: decorators apply from the bottom up, and the limit counts per account.
  @UseGuards(AccountThrottlerGuard)
  @RequireGroupRole("player")
  @ReceiveImage()
  async change(
    @CurrentGroup() { groupId, role }: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", UuidParamPipe) playerId: string,
    @UploadedImage() content: Uint8Array
  ): Promise<PlayerPhoto> {
    return playerPhotoSchema.parse({
      avatarUrl: await this.changePlayerPhoto.execute({
        groupId,
        playerId,
        userId: user.id,
        role,
        content,
      }),
    })
  }
}
