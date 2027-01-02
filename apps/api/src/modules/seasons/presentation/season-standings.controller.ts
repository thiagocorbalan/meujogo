import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
} from "@nestjs/common"
import {
  closeSeasonRequestSchema,
  seasonRankingQuerySchema,
  type CloseSeasonRequest,
  type Season as SeasonResponse,
  type SeasonClosingPreview,
  type SeasonRanking,
  type SeasonRankingQuery,
} from "@meujogo/shared"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { IMAGE_STORE, type ImageStore } from "../../../kernel/image-store.js"
import { CloseSeason } from "../application/close-season.js"
import { GetSeasonRanking } from "../application/get-season-ranking.js"
import { PreviewSeasonClosing } from "../application/preview-season-closing.js"
import { toPreviewResponse, toRankingResponse } from "./season-response.js"

@Controller("groups/:slug/seasons/:seasonId")
export class SeasonStandingsController {
  constructor(
    private readonly getRanking: GetSeasonRanking,
    private readonly previewClosing: PreviewSeasonClosing,
    private readonly closeSeason: CloseSeason,
    @Inject(IMAGE_STORE) private readonly images: ImageStore
  ) {}

  @Get("ranking")
  @RequireGroupRole("player")
  async ranking(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("seasonId", UuidParamPipe) seasonId: string,
    @Query(new ZodValidationPipe(seasonRankingQuerySchema))
    { includeGuests }: SeasonRankingQuery
  ): Promise<SeasonRanking> {
    const ref = { groupId, seasonId }
    const ranking = await this.getRanking.execute({ ...ref, includeGuests })
    return toRankingResponse(ranking, { userId, images: this.images })
  }

  @Get("closing-preview")
  @RequireGroupRole("admin")
  async preview(
    @CurrentGroup() { groupId }: GroupAccess,
    @CurrentUser() { id: userId }: AuthenticatedUser,
    @Param("seasonId", UuidParamPipe) seasonId: string
  ): Promise<SeasonClosingPreview> {
    const preview = await this.previewClosing.execute({ groupId, seasonId })
    return toPreviewResponse(preview, { userId, images: this.images })
  }

  @Post("close")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  close(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("seasonId", UuidParamPipe) seasonId: string,
    @Body(new ZodValidationPipe(closeSeasonRequestSchema))
    { nextName }: CloseSeasonRequest
  ): Promise<SeasonResponse> {
    return this.closeSeason.execute({ groupId, seasonId, nextName })
  }
}
