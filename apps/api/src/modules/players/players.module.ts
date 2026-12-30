import { Module, type Provider } from "@nestjs/common"
import { DATABASE, type Database } from "../../db/database.js"
import { IMAGE_STORE, type ImageStore } from "../../kernel/image-store.js"
import { OPEN_GAMES, type OpenGames } from "../../kernel/open-games.js"
import { PLAYER_GAMES, type PlayerGames } from "../../kernel/player-games.js"
import {
  TRANSACTION_RUNNER,
  type TransactionRunner,
} from "../../kernel/transaction-runner.js"
import { ChangePlayerPhoto } from "./application/change-player-photo.js"
import { ChangePlayerStatus } from "./application/change-player-status.js"
import { CreatePlayer } from "./application/create-player.js"
import { CreatePlayersBatch } from "./application/create-players-batch.js"
import { DeactivatePlayer } from "./application/deactivate-player.js"
import { DeletePlayer } from "./application/delete-player.js"
import { ListPlayerAttributes } from "./application/list-player-attributes.js"
import { ListPlayers } from "./application/list-players.js"
import {
  PLAYER_REPOSITORY,
  type PlayerRepository,
} from "./application/ports/player-repository.js"
import { RatePlayers } from "./application/rate-players.js"
import { ReactivatePlayer } from "./application/reactivate-player.js"
import { UpdateMyPlayer } from "./application/update-my-player.js"
import { UpdatePlayer } from "./application/update-player.js"
import { DrizzlePlayerRepository } from "./infrastructure/drizzle-player-repository.js"
import { PlayerPhotosController } from "./presentation/player-photos.controller.js"
import { PlayerPresenter } from "./presentation/player-presenter.js"
import { PlayersController } from "./presentation/players.controller.js"

const now = () => new Date()

const providers: Provider[] = [
  {
    provide: PLAYER_REPOSITORY,
    inject: [DATABASE],
    useFactory: (db: Database) => new DrizzlePlayerRepository(db),
  },
  PlayerPresenter,
  {
    provide: ListPlayers,
    inject: [PLAYER_REPOSITORY],
    useFactory: (players: PlayerRepository) => new ListPlayers(players),
  },
  {
    provide: ListPlayerAttributes,
    inject: [PLAYER_REPOSITORY],
    useFactory: (players: PlayerRepository) =>
      new ListPlayerAttributes(players),
  },
  {
    provide: CreatePlayer,
    inject: [PLAYER_REPOSITORY, OPEN_GAMES],
    useFactory: (players: PlayerRepository, openGames: OpenGames) =>
      new CreatePlayer(players, openGames, now),
  },
  {
    provide: CreatePlayersBatch,
    inject: [PLAYER_REPOSITORY, OPEN_GAMES],
    useFactory: (players: PlayerRepository, openGames: OpenGames) =>
      new CreatePlayersBatch(players, openGames, now),
  },
  {
    provide: UpdatePlayer,
    inject: [PLAYER_REPOSITORY, PLAYER_GAMES, TRANSACTION_RUNNER, OPEN_GAMES],
    useFactory: (
      players: PlayerRepository,
      games: PlayerGames,
      transactions: TransactionRunner,
      openGames: OpenGames
    ) => new UpdatePlayer(players, games, transactions, openGames, now),
  },
  {
    provide: RatePlayers,
    inject: [PLAYER_REPOSITORY],
    useFactory: (players: PlayerRepository) => new RatePlayers(players, now),
  },
  {
    provide: UpdateMyPlayer,
    inject: [PLAYER_REPOSITORY, OPEN_GAMES],
    useFactory: (players: PlayerRepository, openGames: OpenGames) =>
      new UpdateMyPlayer(players, openGames),
  },
  {
    provide: ChangePlayerStatus,
    inject: [PLAYER_REPOSITORY, PLAYER_GAMES, TRANSACTION_RUNNER, OPEN_GAMES],
    useFactory: (
      players: PlayerRepository,
      games: PlayerGames,
      transactions: TransactionRunner,
      openGames: OpenGames
    ) => new ChangePlayerStatus(players, games, transactions, openGames),
  },
  {
    provide: DeactivatePlayer,
    inject: [ChangePlayerStatus],
    useFactory: (players: ChangePlayerStatus) => new DeactivatePlayer(players),
  },
  {
    provide: ReactivatePlayer,
    inject: [ChangePlayerStatus],
    useFactory: (players: ChangePlayerStatus) => new ReactivatePlayer(players),
  },
  {
    provide: DeletePlayer,
    inject: [PLAYER_REPOSITORY, IMAGE_STORE, OPEN_GAMES],
    useFactory: (
      players: PlayerRepository,
      images: ImageStore,
      openGames: OpenGames
    ) => new DeletePlayer(players, images, openGames),
  },
  {
    provide: ChangePlayerPhoto,
    inject: [PLAYER_REPOSITORY, IMAGE_STORE, OPEN_GAMES],
    useFactory: (
      players: PlayerRepository,
      images: ImageStore,
      openGames: OpenGames
    ) => new ChangePlayerPhoto(players, images, openGames),
  },
]

@Module({
  controllers: [PlayersController, PlayerPhotosController],
  providers,
})
export class PlayersModule {}
