import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common"
import { Throttle } from "@nestjs/throttler"
import {
  createPlayerRequestSchema,
  createPlayersBatchRequestSchema,
  listPlayerAttributesQuerySchema,
  listPlayersQuerySchema,
  ratePlayersRequestSchema,
  updateMyPlayerRequestSchema,
  updatePlayerRequestSchema,
  type CreatePlayerRequest,
  type CreatePlayersBatchRequest,
  type ListPlayerAttributesQuery,
  type ListPlayersQuery,
  type RatePlayersRequest,
  type UpdateMyPlayerRequest,
  type UpdatePlayerRequest,
} from "@meujogo/shared"
import { AccountThrottlerGuard } from "../../../http/account-throttler.guard.js"
import { CurrentGroup } from "../../../http/current-group.decorator.js"
import { CurrentUser } from "../../../http/current-user.decorator.js"
import { RequireGroupRole } from "../../../http/require-group-role.decorator.js"
import { UuidParamPipe } from "../../../http/uuid-param.pipe.js"
import { ZodValidationPipe } from "../../../http/zod-validation.pipe.js"
import type { AuthenticatedUser } from "../../../kernel/authenticated-user.js"
import type { GroupAccess } from "../../../kernel/group-access.js"
import { CreatePlayer } from "../application/create-player.js"
import { CreatePlayersBatch } from "../application/create-players-batch.js"
import { DeactivatePlayer } from "../application/deactivate-player.js"
import { DeletePlayer } from "../application/delete-player.js"
import { ListPlayerAttributes } from "../application/list-player-attributes.js"
import { ListPlayers } from "../application/list-players.js"
import { RatePlayers } from "../application/rate-players.js"
import { ReactivatePlayer } from "../application/reactivate-player.js"
import { UpdateMyPlayer } from "../application/update-my-player.js"
import { UpdatePlayer } from "../application/update-player.js"
import { PLAYER_CHANGE_THROTTLE } from "./player-change-throttle.js"
import { PlayerPresenter } from "./player-presenter.js"

@Controller("groups/:slug/players")
export class PlayersController {
  constructor(
    private readonly listPlayers: ListPlayers,
    private readonly listPlayerAttributes: ListPlayerAttributes,
    private readonly createPlayer: CreatePlayer,
    private readonly createPlayersBatch: CreatePlayersBatch,
    private readonly ratePlayers: RatePlayers,
    private readonly updatePlayer: UpdatePlayer,
    private readonly updateMyPlayer: UpdateMyPlayer,
    private readonly deactivatePlayer: DeactivatePlayer,
    private readonly reactivatePlayer: ReactivatePlayer,
    private readonly deletePlayer: DeletePlayer,
    private readonly presenter: PlayerPresenter
  ) {}

  @Get()
  @RequireGroupRole("player")
  async list(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listPlayersQuerySchema))
    { status }: ListPlayersQuery
  ) {
    const players = await this.listPlayers.execute({
      groupId: group.groupId,
      status,
    })
    return this.presenter.many(players, { group, user })
  }

  @Post()
  @RequireGroupRole("admin")
  async create(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPlayerRequestSchema))
    player: CreatePlayerRequest
  ) {
    const created = await this.createPlayer.execute({
      groupId: group.groupId,
      player,
    })
    return this.presenter.one(created, { group, user })
  }

  @Post("batch")
  @RequireGroupRole("admin")
  async createBatch(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPlayersBatchRequestSchema))
    { names }: CreatePlayersBatchRequest
  ) {
    const created = await this.createPlayersBatch.execute({
      groupId: group.groupId,
      names,
    })
    return this.presenter.many(created, { group, user })
  }

  // The fixed paths come before `:id`, which would otherwise take them as an id.
  @Get("attributes")
  @RequireGroupRole("admin")
  async listAttributes(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listPlayerAttributesQuerySchema))
    { rated }: ListPlayerAttributesQuery
  ) {
    const players = await this.listPlayerAttributes.execute({
      groupId: group.groupId,
      rated,
    })
    return this.presenter.many(players, { group, user })
  }

  @Put("attributes")
  @RequireGroupRole("admin")
  async rate(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(ratePlayersRequestSchema))
    { ratings }: RatePlayersRequest
  ) {
    const rated = await this.ratePlayers.execute({
      groupId: group.groupId,
      ratings,
    })
    return this.presenter.many(rated, { group, user })
  }

  @Patch("me")
  @Throttle({ default: PLAYER_CHANGE_THROTTLE })
  // Above the role: decorators apply from the bottom up, and the limit counts per account.
  @UseGuards(AccountThrottlerGuard)
  @RequireGroupRole("player")
  async updateMine(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateMyPlayerRequestSchema))
    changes: UpdateMyPlayerRequest
  ) {
    const updated = await this.updateMyPlayer.execute(
      { groupId: group.groupId, userId: user.id },
      changes
    )
    return this.presenter.one(updated, { group, user })
  }

  @Patch(":id")
  @RequireGroupRole("admin")
  async update(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", UuidParamPipe) playerId: string,
    @Body(new ZodValidationPipe(updatePlayerRequestSchema))
    changes: UpdatePlayerRequest
  ) {
    const updated = await this.updatePlayer.execute(
      { groupId: group.groupId, playerId, changedBy: user.id },
      changes
    )
    return this.presenter.one(updated, { group, user })
  }

  @Post(":id/deactivate")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async deactivate(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", UuidParamPipe) playerId: string
  ) {
    const updated = await this.deactivatePlayer.execute({
      groupId: group.groupId,
      playerId,
      changedBy: user.id,
    })
    return this.presenter.one(updated, { group, user })
  }

  @Post(":id/reactivate")
  @HttpCode(HttpStatus.OK)
  @RequireGroupRole("admin")
  async reactivate(
    @CurrentGroup() group: GroupAccess,
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", UuidParamPipe) playerId: string
  ) {
    const updated = await this.reactivatePlayer.execute({
      groupId: group.groupId,
      playerId,
      changedBy: user.id,
    })
    return this.presenter.one(updated, { group, user })
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireGroupRole("admin")
  async delete(
    @CurrentGroup() { groupId }: GroupAccess,
    @Param("id", UuidParamPipe) playerId: string
  ): Promise<void> {
    await this.deletePlayer.execute({ groupId, playerId })
  }
}
