import type { MatchCommand } from "@meujogo/engines"
import { z } from "zod"
import type { QueuedCommand, RejectedCommand } from "../application/command-queue"

const secondsSchema = z.int().min(0)
/** Letters, numbers and hyphens, so that an e-mail never passes for one. */
const nameSchema = z.string().regex(/^[\w-]+$/)

const codeSchema = z.string().regex(/^[a-z][a-z0-9_]*$/)

const clockShape = { clientEventId: z.uuid(), playedS: secondsSchema }
const seenShape = { ...clockShape, seenPauses: z.array(z.uuid()) }

function newRecordSchemaWith(object: typeof z.object) {
  const squadSchema = object({
    goalkeeperMode: z.enum(["none", "fixed", "per_team"]),
    reservedGoalkeeperIds: z.array(z.uuid()),
    players: z.array(
      object({
        playerId: z.uuid(),
        status: z.enum(["confirmed", "queued", "injured", "declined", "inactive"]).nullable(),
        teamId: z.uuid().nullable(),
        position: z.enum(["outfield", "goalkeeper"]),
      })
    ),
  })

  const commandSchema = z.discriminatedUnion("type", [
    object({
      type: z.literal("goal"),
      ...seenShape,
      playerId: z.uuid(),
      isPenalty: z.boolean(),
      assistPlayerId: z.uuid().optional(),
    }),
    object({ type: z.literal("own_goal"), ...seenShape, playerId: z.uuid() }),
    object({
      type: z.literal("missed_penalty"),
      ...seenShape,
      playerId: z.uuid(),
      result: z.enum(["saved", "off_target"]),
    }),
    object({ type: z.literal("assist"), goalEventId: z.uuid(), assistPlayerId: z.uuid() }),
    object({ type: z.literal("undo"), targetId: z.uuid() }),
    object({ type: z.literal("pause"), ...clockShape }),
    object({ type: z.literal("resume"), ...clockShape, pausedForS: secondsSchema }),
    object({
      type: z.literal("substitution"),
      ...seenShape,
      outPlayerId: z.uuid(),
      inPlayerId: z.uuid(),
      reason: z.enum(["fatigue", "rotation", "none"]),
      isTemporary: z.boolean(),
      squad: squadSchema,
    }),
    object({
      type: z.literal("injury"),
      ...seenShape,
      outPlayerId: z.uuid(),
      inPlayerId: z.uuid().optional(),
      squad: squadSchema,
    }),
    object({
      type: z.literal("goalkeeper_change"),
      ...seenShape,
      slot: z.union([object({ side: z.enum(["a", "b"]) }), object({ teamId: z.uuid() })]),
      outPlayerId: z.uuid().optional(),
      inPlayerId: z.uuid(),
      replacementPlayerId: z.uuid().optional(),
      squad: squadSchema,
    }),
  ]) satisfies z.ZodType<MatchCommand>

  return object({
    accountId: nameSchema,
    slug: nameSchema,
    sessionId: nameSchema,
    matchId: nameSchema,
    command: commandSchema,
    givenAtMs: z.number(),
    givenAtWallMs: z.number(),
    gameStartsAt: z.iso.datetime().optional(),
    /** `null` until the server says that it does not hold. */
    refusalCode: codeSchema.nullable(),
  })
}

/** Nothing that is not listed here goes to the device. */
export const newRecordSchema = newRecordSchemaWith(z.strictObject as typeof z.object)

/** A newer version of the app may have kept more in it, which this one leaves out of what it uses. */
const recordSchema = newRecordSchemaWith(z.object).extend({
  key: z.int(),
  gameStartsAt: z.iso.datetime().optional().catch(undefined),
})

/** What there is to know of one that only another version of the app can use. */
const headerSchema = z.object({ accountId: nameSchema, matchId: nameSchema, givenAtWallMs: z.number() })

/** `null` for one that is broken. */
export function headerOf(stored: unknown): z.infer<typeof headerSchema> | null {
  return headerSchema.safeParse(stored).data ?? null
}

export type CommandRecord = z.infer<typeof recordSchema>

/** `null` for one that is broken, or of a kind that this version of the app does not know. */
export function recordOf(stored: unknown): CommandRecord | null {
  return recordSchema.safeParse(stored).data ?? null
}

export function queuedOf({ key, command, givenAtMs, givenAtWallMs, gameStartsAt }: CommandRecord): QueuedCommand {
  return { key, command, givenAtMs, givenAtWallMs, gameStartsAt }
}

export function rejectedOf(record: CommandRecord): RejectedCommand | null {
  return record.refusalCode === null ? null : { ...queuedOf(record), code: record.refusalCode }
}

/** Who comes in by it. */
export function enteringIn({ command }: CommandRecord): string[] {
  const inPlayerId = "inPlayerId" in command ? command.inPlayerId : undefined
  const replacementPlayerId = command.type === "goalkeeper_change" ? command.replacementPlayerId : undefined
  return [inPlayerId, replacementPlayerId].filter((id) => id !== undefined)
}

/** What another tab says that was rejected there. */
export const rejectionElsewhereSchema = z.strictObject({ key: z.int(), code: codeSchema })
