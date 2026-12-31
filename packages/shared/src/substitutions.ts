import { z } from "zod"
import {
  changeReasonSchema,
  eventIdSchema,
  playerIdSchema,
  seenSecondShape,
} from "./match-events.ts"
import { goalkeeperSlotSchema } from "./setup.ts"

const PLAYER_REPEATED = "Este jogador está repetido."
const REASON_INVALID = "Escolha o motivo."
const TYPE_INVALID = "Escolha se a troca é só desta partida."
const ENTERING_REQUIRED = "Escolha quem entra."
const MATCH_INVALID = "Partida inválida."
const TEAM_INVALID = "Time inválido."

/** What the server says of the fields that only it can refuse. */
export const SUBSTITUTION_FIELD_TEXTS = {
  /** Who came in only for the match has no place in the team to give. */
  type: "Quem entrou só nesta partida só pode ser trocado nesta partida.",
  /** Who left the field and still is of the team has no other place to give. */
  typeOfWhoReturns: "Quem já é do time volta só para esta partida.",
  slot: "Este gol não é deste jogo.",
  replacementPlayerId: "Escolha quem entra na linha no lugar dele.",
} as const

const reasonSchema = z.enum(
  ["injury", ...changeReasonSchema.options],
  REASON_INVALID
)

const teamIdSchema = z.uuid(TEAM_INVALID).toLowerCase()

const exchangeSchema = z.object({
  outPlayerId: playerIdSchema,
  /** Left out only in an injury, when nobody comes in. */
  inPlayerId: playerIdSchema.optional(),
  reason: reasonSchema,
})

type Exchange = z.infer<typeof exchangeSchema>

const hasWhoEnters = ({ reason, inPlayerId }: Exchange) =>
  reason === "injury" || inPlayerId !== undefined
const changesPlayer = ({ outPlayerId, inPlayerId }: Exchange) =>
  outPlayerId !== inPlayerId

const WHO_ENTERS = { path: ["inPlayerId"], error: ENTERING_REQUIRED }
const ANOTHER_PLAYER = { path: ["inPlayerId"], error: PLAYER_REPEATED }

export const substituteInMatchRequestSchema = exchangeSchema
  .extend({
    ...seenSecondShape,
    clientEventId: eventIdSchema,
    /** Whether the teams of the session stay the same after the match. */
    type: z.enum(["temporary", "permanent"], TYPE_INVALID),
  })
  .refine(hasWhoEnters, WHO_ENTERS)
  .refine(changesPlayer, ANOTHER_PLAYER)
  .refine(({ reason, type }) => reason !== "injury" || type === "permanent", {
    path: ["type"],
    error: "Quem se machuca não volta nesta partida.",
  })

/** Always for good. */
export const substituteBetweenMatchesRequestSchema = exchangeSchema
  .extend({
    /**
     * The one that who leaves had on the screen, so that a repeated request does not
     * change two teams back. `null` for a goalkeeper without a team.
     */
    teamId: teamIdSchema.nullable(),
  })
  .refine(hasWhoEnters, WHO_ENTERS)
  .refine(changesPlayer, ANOTHER_PLAYER)

export const changeGoalkeeperRequestSchema = z
  .object({
    clientEventId: eventIdSchema,
    slot: goalkeeperSlotSchema,
    /** Who is in the goal. Left out when it is empty. */
    outPlayerId: playerIdSchema.optional(),
    inPlayerId: playerIdSchema,
    /**
     * Who takes the line when a field player goes to the goal. While a match is
     * played, also `outPlayerId` or who had left the field, when of the same team. With
     * a place in the line, `outPlayerId` whoever goes to the goal.
     */
    replacementPlayerId: playerIdSchema.optional(),
    /** The match being played. */
    match: z
      .object(
        {
          id: z.uuid(MATCH_INVALID).toLowerCase(),
          ...seenSecondShape,
        },
        MATCH_INVALID
      )
      .optional(),
    /** The teams that are about to play, in the place of `match` between two matches. */
    nextMatch: z
      .object({ teamAId: teamIdSchema, teamBId: teamIdSchema }, MATCH_INVALID)
      .refine(({ teamAId, teamBId }) => teamAId !== teamBId, {
        path: ["teamBId"],
        error: "Escolha dois times diferentes.",
      })
      .optional(),
  })
  .refine(
    ({ match, nextMatch }) =>
      (match === undefined) !== (nextMatch === undefined),
    {
      path: ["match"],
      error: MATCH_INVALID,
    }
  )
  .refine(
    ({ inPlayerId, outPlayerId }) => inPlayerId !== outPlayerId,
    ANOTHER_PLAYER
  )
  .refine(
    ({ inPlayerId, replacementPlayerId }) => inPlayerId !== replacementPlayerId,
    {
      path: ["replacementPlayerId"],
      error: PLAYER_REPEATED,
    }
  )

export type SubstituteInMatchRequest = z.infer<
  typeof substituteInMatchRequestSchema
>
export type SubstituteBetweenMatchesRequest = z.infer<
  typeof substituteBetweenMatchesRequestSchema
>
export type ChangeGoalkeeperRequest = z.infer<
  typeof changeGoalkeeperRequestSchema
>
