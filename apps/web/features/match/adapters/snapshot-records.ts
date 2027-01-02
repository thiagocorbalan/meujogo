import { matchFormatSchema, type MatchEvent, type MatchTeam, type PlayerIdentity } from "@meujogo/shared"
import { z } from "zod"
import type { Snapshot, SnapshotHeader, SnapshotSource } from "../application/match-snapshot"

const idSchema = z.uuid()
/** Letters, numbers and hyphens, so that an e-mail never passes for one. */
const nameSchema = z.string().regex(/^[\w-]+$/)
const momentSchema = z.iso.datetime()
const countSchema = z.int().min(0)
const scoreSchema = z.object({ a: countSchema, b: countSchema })
const roleSchema = z.enum(["outfield", "goalkeeper"])
const matchStatusSchema = z.enum(["in_progress", "awaiting_tiebreak", "finished"])
const goalkeeperModeSchema = z.enum(["fixed", "per_team", "none"])

const personSchema = z.object({ id: idSchema, name: z.string(), nickname: z.string().nullable(), position: roleSchema })
const teamSchema = z.object({ id: idSchema, name: z.string(), colorName: z.string(), colorHex: z.string().regex(/^#[0-9A-F]{6}$/) })
const matchTeamSchema = teamSchema.extend({ players: z.array(personSchema.extend({ role: roleSchema })) })

const eventSchema = z.object({ id: idSchema, minuteS: countSchema.nullable(), teamId: idSchema, playerId: idSchema, recordedByMe: z.boolean() })
const relatedSchema = idSchema.nullable()
const slotSchema = z.union([z.object({ side: z.enum(["a", "b"]) }), z.object({ teamId: idSchema })])
const eventsSchema = z.discriminatedUnion("type", [
  eventSchema.extend({ type: z.literal("goal"), isPenalty: z.boolean(), relatedPlayerId: relatedSchema }),
  eventSchema.extend({ type: z.literal("own_goal"), relatedPlayerId: z.null() }),
  eventSchema.extend({ type: z.literal("missed_penalty"), result: z.enum(["saved", "off_target"]), relatedPlayerId: relatedSchema }),
  eventSchema.extend({
    type: z.literal("substitution"),
    relatedPlayerId: idSchema,
    reason: z.enum(["fatigue", "rotation", "none"]),
    isTemporary: z.boolean(),
  }),
  eventSchema.extend({ type: z.literal("injury"), relatedPlayerId: relatedSchema }),
  eventSchema.extend({
    type: z.literal("goalkeeper_change"),
    slot: slotSchema,
    relatedPlayerId: relatedSchema,
    replacementPlayerId: relatedSchema,
    isBetweenMatches: z.boolean(),
  }),
]) satisfies z.ZodType<MatchEvent>

const matchSchema = z.object({
  id: idSchema,
  number: countSchema,
  status: matchStatusSchema,
  teams: z.object({ a: matchTeamSchema, b: matchTeamSchema }),
  participations: z.array(
    z.object({ playerId: idSchema, teamId: idSchema, role: roleSchema, enteredAtS: countSchema, leftAtS: countSchema.nullable() })
  ),
  people: z.array(personSchema),
  reservedGoalkeeperIds: z.array(idSchema),
  startedAt: momentSchema,
  endedAt: momentSchema.nullable(),
  endedBy: z.object({ name: z.string(), isMe: z.boolean() }).nullable(),
  pauses: z.array(z.object({ clientEventId: idSchema, pausedAt: momentSchema, resumedAt: momentSchema.nullable() })),
  events: z.array(eventsSchema),
  voidedEventIds: z.array(idSchema),
  undoableEventId: idSchema.nullable(),
  score: scoreSchema,
  durationMin: countSchema,
  advancingTeamId: idSchema.nullable(),
  canReopen: z.boolean(),
  serverNow: momentSchema,
  lastFinishedAt: momentSchema.nullable(),
  receivedAtWallMs: z.number(),
})

const sessionSchema = z.object({
  id: idSchema,
  startsAt: momentSchema,
  status: z.enum(["preparing", "drawn", "in_progress", "closed", "canceled", "voided"]),
  /** Without it, an older version of the app kept the match. */
  matchFormat: matchFormatSchema.default("short"),
  plannedMatches: countSchema,
  config: z.object({ assistsEnabled: z.boolean(), goalkeeperMode: goalkeeperModeSchema, fieldPlayersPerTeam: countSchema }),
  teams: z.array(teamSchema.extend({ position: countSchema })),
  matches: z.array(
    z.object({
      id: idSchema,
      number: countSchema,
      status: matchStatusSchema,
      teamAId: idSchema,
      teamBId: idSchema,
      advancingTeamId: idSchema.nullable(),
      score: scoreSchema,
    })
  ),
})

/** All that goes to the device, each field by its name: what the API starts to send stays out until it is asked for here. */
const recordSchema = z.object({
  accountId: nameSchema,
  matchId: idSchema,
  group: z.object({ id: idSchema, slug: nameSchema, name: z.string(), role: z.enum(["owner", "admin", "moderator", "player"]) }),
  match: matchSchema,
  session: sessionSchema,
  players: z
    .array(
      personSchema.extend({
        status: z.enum(["confirmed", "queued", "injured", "declined"]).nullable(),
        queuePosition: countSchema.nullable(),
        teamId: idSchema.nullable(),
        isActive: z.boolean(),
      })
    )
    .nullable(),
})

export type SnapshotRecord = z.infer<typeof recordSchema>

/** Throws when something does not have the shape that the device keeps. */
export function recordOf({ attendance, ...source }: SnapshotSource): SnapshotRecord {
  return recordSchema.parse({ ...source, players: attendance && attendance.players })
}

/** `null` for one that is broken, or that another version of the app wrote. */
export function readRecord(stored: unknown): SnapshotRecord | null {
  return recordSchema.safeParse(stored).data ?? null
}

/** Without who can come in, except for the names of these. */
export function withoutPlayers({ players, match, ...record }: SnapshotRecord, namedIds: ReadonlySet<string>): SnapshotRecord {
  const isMissing = ({ id }: { id: string }) => namedIds.has(id) && !match.people.some((person) => person.id === id)
  const named = (players ?? []).filter(isMissing).map((player) => personSchema.parse(player))
  return { ...record, match: { ...match, people: [...match.people, ...named] }, players: null }
}

/** Any part of one, by which it is found. */
const headerSchema = z.object({
  accountId: z.string(),
  matchId: z.string(),
  group: z.object({ id: z.string(), slug: z.string() }),
  match: matchSchema.pick({ status: true, receivedAtWallMs: true }),
}) satisfies z.ZodType<SnapshotHeader>

export function headerOf(stored: unknown): SnapshotHeader | null {
  return headerSchema.safeParse(stored).data ?? null
}

/** What the types of the API ask for, and the screen of a match does not show. */
const PERSON_UNKNOWN = { avatarUrl: null, type: "regular", elo: 0, isMe: false } as const
const CONFIG_UNKNOWN = {
  maxTeams: 0,
  sessionDurationMin: 0,
  matchDurationMin: 0,
  changeoverEnabled: false,
  changeoverMin: 0,
  rotationMode: "winner_stays",
  leftoverPolicy: "substitution_only",
  drawMode: "random",
  eloKFactor: 0,
} as const
const COUNTER_UNKNOWN = {
  outfieldConfirmed: 0,
  teamCount: 0,
  missingForNextTeam: null,
  missingForDraw: 0,
  goalkeepersConfirmed: 0,
  goalkeeperLimit: null,
}

export function snapshotOf({ group, match, session, players, ...ids }: SnapshotRecord, receivedAtMs: number): Snapshot {
  const { a, b } = match.teams
  return {
    ...ids,
    group: { ...group, emblemUrl: null, accentColor: null },
    match: { ...match, receivedAtMs, isFromClosedPage: true, teams: { a: matchTeamOf(a), b: matchTeamOf(b) }, people: match.people.map(personOf) },
    session: {
      ...session,
      venue: { id: "", name: null, address: null, mapsUrl: null },
      config: { ...CONFIG_UNKNOWN, ...session.config },
      teams: session.teams.map((team) => ({ ...team, players: [] })),
      queue: [],
      setup: null,
      changeover: null,
      result: null,
    },
    attendance: players && {
      players: players.map(personOf),
      counter: COUNTER_UNKNOWN,
      openSpots: [],
      me: null,
      serverNow: match.serverNow,
    },
  }
}

function personOf<Kept extends z.infer<typeof personSchema>>(person: Kept): Kept & PlayerIdentity {
  return { ...PERSON_UNKNOWN, ...person }
}

function matchTeamOf(team: z.infer<typeof matchTeamSchema>): MatchTeam {
  return { ...team, players: team.players.map(personOf) }
}
