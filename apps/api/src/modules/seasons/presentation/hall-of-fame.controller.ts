import { Controller, Get, Inject, Query } from "@nestjs/common"
import {
  hallOfFameQuerySchema,
  hallOfFameSchema,
  type HallOfFame,
  type HallOfFameQuery,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import {
  CHAMPION_PHOTO_URLS,
  type ChampionPhotoUrls,
} from "../../../kernel/champion-photo-urls.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { GetHallOfFame } from "../application/get-hall-of-fame.js"
import { toHallOfFameResponse } from "./hall-of-fame-response.js"

@Controller("groups/:slug/hall-of-fame")
export class HallOfFameController {
  constructor(
    private readonly getHallOfFame: GetHallOfFame,
    @Inject(IMAGE_STORE) private readonly images: ImageStore,
    @Inject(CHAMPION_PHOTO_URLS) private readonly photoUrls: ChampionPhotoUrls
  ) {}

  @Get()
  @RequireGroupRole("player")
  async read(
    @CurrentGroup() { groupId, slug }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Query(new ZodValidationPipe(hallOfFameQuerySchema))
    { season: seasonId }: HallOfFameQuery
  ): Promise<HallOfFame> {
    const hall = await this.getHallOfFame.execute({ groupId, seasonId })
    return hallOfFameSchema.parse(
      toHallOfFameResponse(hall, {
        ...{ userId, slug, images: this.images, photoUrls: this.photoUrls },
      })
    )
  }
}
