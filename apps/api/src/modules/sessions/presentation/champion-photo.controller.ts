import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Put,
  StreamableFile,
} from "@nestjs/common"
import {
  championPhotoSchema,
  type ChampionPhoto as ChampionPhotoResponse,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { ReceiveImage, UploadedImage } from "../../../http/image-upload.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import {
  CHAMPION_PHOTO_URLS,
  type ChampionPhotoUrls,
} from "../../../kernel/champion-photo-urls.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { ChangeChampionPhoto } from "../application/change-champion-photo.js"
import { DeleteChampionPhoto } from "../application/delete-champion-photo.js"
import { ReadChampionPhoto } from "../application/read-champion-photo.js"

@Controller("groups/:slug/sessions/:sessionId/champion-photo")
export class ChampionPhotoController {
  constructor(
    private readonly readPhoto: ReadChampionPhoto,
    private readonly changePhoto: ChangeChampionPhoto,
    private readonly deletePhoto: DeleteChampionPhoto,
    @Inject(CHAMPION_PHOTO_URLS) private readonly urls: ChampionPhotoUrls
  ) {}

  @Get()
  @RequireGroupRole("player")
  async read(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<StreamableFile> {
    const content = await this.readPhoto.execute({ groupId, sessionId })
    return new StreamableFile(content, { type: "image/webp" })
  }

  @Put()
  @RequireGroupRole("admin")
  @ReceiveImage()
  async change(
    @CurrentGroup() { groupId, slug }: GroupAccess,
    @Param("sessionId", UuidParamPipe) sessionId: string,
    @UploadedImage() content: Uint8Array
  ): Promise<ChampionPhotoResponse> {
    const ref = { groupId, sessionId }
    const key = await this.changePhoto.execute({ ...ref, content })
    return championPhotoSchema.parse({
      championPhotoUrl: this.urls.urlOf({ slug, sessionId, key }),
    })
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireGroupRole("admin")
  async delete(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("sessionId", UuidParamPipe) sessionId: string
  ): Promise<void> {
    await this.deletePhoto.execute({ groupId, sessionId })
  }
}
