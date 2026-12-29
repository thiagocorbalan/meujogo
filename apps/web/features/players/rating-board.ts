import { MAX_PLAYER_RATINGS, type PlayerRating, type PlayerWithAttributes } from "@meujogo/shared"
import type { AttributeValues } from "@meujogo/ui/components/mj/attribute-rating"
import { attributesOf } from "./player-attributes"

/** The list being rated. While someone is touched, neither the order nor who was touched follows the API. */
export type RatingBoard = {
  /** The last list the API answered, as it came. */
  source: readonly PlayerWithAttributes[]
  players: readonly PlayerWithAttributes[]
  touched: ReadonlyMap<string, AttributeValues>
  /** Who was touched and is not in the list any more. */
  missing: readonly PlayerWithAttributes[]
}

export const EMPTY_BOARD: RatingBoard = { source: [], players: [], touched: new Map(), missing: [] }

export function receive(board: RatingBoard, source: readonly PlayerWithAttributes[]): RatingBoard {
  const { touched } = board
  if (touched.size === 0) return { ...board, source, players: source, missing: [] }

  const known = [...board.players, ...board.missing]
  const knownById = new Map(known.map((player) => [player.id, player]))
  const places = new Map(board.players.map(({ id }, index) => [id, index]))
  const placeOf = ({ id }: PlayerWithAttributes) => places.get(id) ?? places.size
  const sourceIds = new Set(source.map(({ id }) => id))
  return {
    source,
    players: source
      .map((player) => (touched.has(player.id) ? (knownById.get(player.id) ?? player) : player))
      .toSorted((one, other) => placeOf(one) - placeOf(other)),
    touched,
    missing: known.filter(({ id }) => touched.has(id) && !sourceIds.has(id)),
  }
}

/** Choosing the level that is already marked counts too: it is how a player gets confirmed. */
export function touch(board: RatingBoard, id: string, values: AttributeValues): RatingBoard {
  return { ...board, touched: new Map(board.touched).set(id, attributesOf(values)) }
}

export function countTouched({ touched, missing }: RatingBoard): number {
  return touched.size - missing.length
}

/** What fits in one request. */
export function ratingsToSave({ players, touched }: RatingBoard): PlayerRating[] {
  return players
    .flatMap(({ id }) => {
      const values = touched.get(id)
      return values ? [{ playerId: id, ...values }] : []
    })
    .slice(0, MAX_PLAYER_RATINGS)
}

export function forgetSaved(board: RatingBoard, saved: readonly PlayerRating[]): RatingBoard {
  const done = new Set([...saved.map(({ playerId }) => playerId), ...board.missing.map(({ id }) => id)])
  const touched = new Map([...board.touched].filter(([id]) => !done.has(id)))
  return receive({ ...board, touched, missing: [] }, board.source)
}
