import { describe, expect, it } from "vitest"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleMatchEvents } from "./drizzle-match-events.js"

const session = { groupId: "group_1", sessionId: "session_1" }
const ref = { ...session, matchId: "match_1" }
const AT = new Date("2026-12-29T23:00:00Z")

const RECORDED = {
  clientEventId: "event_1",
  minuteS: 60,
  teamId: "team_1",
  playerId: "ana",
  relatedPlayerId: "bia",
  isVoided: false,
} as const
const GOAL = { ...RECORDED, type: "goal", isPenalty: false } as const
const OWN_GOAL = {
  ...RECORDED,
  type: "own_goal",
  relatedPlayerId: null,
} as const
const MISSED = {
  ...RECORDED,
  type: "missed_penalty",
  result: "saved",
} as const

const SUBSTITUTION = {
  ...RECORDED,
  type: "substitution",
  reason: "fatigue",
  isTemporary: true,
} as const
const INJURY = { ...RECORDED, type: "injury", relatedPlayerId: null } as const
const CHANGE = {
  ...RECORDED,
  type: "goalkeeper_change",
  slot: { side: "a" },
  replacementPlayerId: "caio",
  isBetweenMatches: false,
} as const

/** In the order of the columns that are read. */
const rowOf = (
  type: string,
  payload: object,
  {
    player = "ana" as string | null,
    related = null as string | null,
    voidedAt = null as string | null,
    voidedBy = null as string | null,
  } = {}
) => [
  ...["event_1", type, 60, "team_1", player, related],
  ...[payload, "mila", voidedAt, voidedBy],
]

function using(rows: unknown[][] = []) {
  const { db, queries } = databaseAnswering(() => rows)
  return { events: new DrizzleMatchEvents(db), queries }
}

describe("DrizzleMatchEvents: reading", () => {
  it("reads only the match of the group and session, in the order they were recorded", async () => {
    const { events, queries } = using()

    await events.listEvents(ref)

    const [ofMatch] = queries
    expect(ofMatch?.text).toContain(
      `("match_event"."group_id" = $1 and "match_event"."session_id" = $2) and "match_event"."match_id" = $3`
    )
    expect(ofMatch?.params.slice(0, 3)).toEqual([
      "group_1",
      "session_1",
      "match_1",
    ])
    expect(ofMatch?.text).toMatch(
      /order by "match_event"\."created_at" asc, "match_event"\."id" asc$/
    )
  })

  it("asks only for the types that it knows", async () => {
    const { events, queries } = using()
    await events.listEvents(ref)
    expect(queries[0]?.text).toContain(
      `"match_event"."type" in ($4, $5, $6, $7, $8, $9)`
    )
    expect(queries[0]?.params.slice(3)).toEqual([
      "goal",
      "own_goal",
      "missed_penalty",
      "substitution",
      "injury",
      "goalkeeper_change",
    ])
  })

  it("gives each type what is its own, with who recorded it and if it was voided", async () => {
    const byMila = { recordedBy: "mila", voidedBy: null, replaces: null }
    const { events } = using([
      rowOf("goal", { isPenalty: false }, { related: "bia" }),
      rowOf(
        "own_goal",
        { replaces: "event_0" },
        { voidedAt: "2026-12-29 23:05:00+00", voidedBy: "ana" }
      ),
      rowOf("missed_penalty", { result: "saved" }, { related: "bia" }),
    ])
    await expect(events.listEvents(ref)).resolves.toEqual([
      { ...GOAL, ...byMila },
      {
        ...{ ...OWN_GOAL, ...byMila },
        ...{ isVoided: true, voidedBy: "ana", replaces: "event_0" },
      },
      { ...MISSED, ...byMila },
    ])
  })

  it.each([
    [SUBSTITUTION, { reason: "fatigue", isTemporary: true }],
    [INJURY, {}],
    [
      CHANGE,
      {
        slot: { side: "a" },
        replacementPlayerId: "caio",
        isBetweenMatches: false,
      },
    ],
  ])(
    "reads back a $type as it was recorded, without who moved with it",
    async (event, payload) => {
      const { events, queries } = using()
      const squad = { places: [], injuredAt: AT }
      const record = { recordedBy: "mila", recordedAt: AT }
      await events.recordEvent(ref, event, { ...record, squad })
      const stored = JSON.stringify({ ...payload, squad })
      expect(queries[0]?.params).toContain(stored)

      const row = rowOf(event.type, JSON.parse(stored) as object, {
        related: event.relatedPlayerId,
      })
      const byMila = { recordedBy: "mila", voidedBy: null, replaces: null }
      await expect(using([row]).events.listEvents(ref)).resolves.toEqual([
        { ...event, ...byMila },
      ])
    }
  )

  it("gives who moved with the event only to who asks for that event", async () => {
    const place = { answer: "queued", queuePosition: 2, teamId: null } as const
    const places = [
      {
        ...{ sessionId: "session_1", playerId: "bia", before: place },
        after: { answer: "confirmed", queuePosition: null, teamId: "team_1" },
        previousTeamSize: null,
      },
    ]
    const squad = JSON.parse(
      JSON.stringify({ places, injuredAt: AT })
    ) as object
    const { events, queries } = using([[{ squad }]])

    await expect(events.readSquadRecord(ref, "event_1")).resolves.toEqual({
      ...{ places, injuredAt: AT },
    })
    expect(queries[0]?.params).toEqual([
      ...["group_1", "session_1", "match_1", "event_1"],
    ])
    await expect(
      using([[{}]]).events.readSquadRecord(ref, "event_1")
    ).resolves.toBeNull()
  })

  it("looks for an event in the matches of the session", async () => {
    const { events, queries } = using([["event_1"]])
    await expect(events.hasEvent(session, "event_1")).resolves.toBe(true)
    expect(queries[0]?.params.slice(0, 3)).toEqual([
      ...["group_1", "session_1", "event_1"],
    ])
    await expect(using().events.hasEvent(session, "event_1")).resolves.toBe(
      false
    )
  })

  it.each([
    ["a goal without its payload", rowOf("goal", {})],
    [
      "a missed penalty with another result",
      rowOf("missed_penalty", { result: "goal" }),
    ],
    ["an event without a player", rowOf("own_goal", {}, { player: null })],
    ["a type that it does not know", rowOf("expulsion", {})],
  ])("refuses %s", async (_what, row) => {
    await expect(using([row]).events.listEvents(ref)).rejects.toThrow()
  })

  it("never lets the payload take the place of a column", async () => {
    const payload = { isPenalty: true, playerId: "caio", type: "own_goal" }
    const [event] = await using([rowOf("goal", payload)]).events.listEvents(ref)
    expect(event).toMatchObject({ type: "goal", playerId: "ana" })
  })

  it("asks the session only for the goals that count, with nothing but what the score needs", async () => {
    const { events, queries } = using()
    await events.listScoringEvents(session)
    expect(queries).toEqual([
      {
        text: `select "match_id", "type", "team_id" from "match_event" where (("match_event"."group_id" = $1 and "match_event"."session_id" = $2) and "match_event"."type" in ($3, $4) and "match_event"."voided_at" is null)`,
        params: ["group_1", "session_1", "goal", "own_goal"],
      },
    ])
  })

  it("separates the goals of a session by match", async () => {
    const { events } = using([
      ["m1", "goal", "team_1"],
      ["m2", "own_goal", "team_1"],
      ["m1", "own_goal", "team_2"],
    ])
    const byMatch = await events.listScoringEvents(session)
    expect([...byMatch]).toEqual([
      [
        "m1",
        [
          { type: "goal", teamId: "team_1" },
          { type: "own_goal", teamId: "team_2" },
        ],
      ],
      ["m2", [{ type: "own_goal", teamId: "team_1" }]],
    ])
  })
})

describe("DrizzleMatchEvents: writing", () => {
  const record = { recordedBy: "mila", recordedAt: AT }

  it.each([
    [GOAL, { isPenalty: false }, "bia"],
    [OWN_GOAL, {}, null],
    [MISSED, { result: "saved" }, "bia"],
  ])("records once a $type", async (event, payload, related) => {
    const { events, queries } = using()

    await events.recordEvent(ref, event, record)

    expect(queries[0]?.text).toMatch(
      /^insert into "match_event" .* on conflict \("match_id","client_event_id"\) do nothing$/
    )
    expect(queries[0]?.params).toEqual([
      ...["group_1", "session_1", "match_1", "event_1", event.type, 60],
      ...["team_1", "ana", related, JSON.stringify(payload)],
      ...["mila", AT.toISOString()],
    ])
  })

  it("keeps in the payload which event it takes the place of", async () => {
    const { events, queries } = using()
    await events.recordEvent(ref, GOAL, { ...record, replaces: "event_0" })
    expect(queries[0]?.params).toContain(
      JSON.stringify({ isPenalty: false, replaces: "event_0" })
    )
  })

  it("voids only that event of the match, once", async () => {
    const { events, queries } = using()

    await events.voidEvent(ref, "event_1", { voidedBy: "ana", voidedAt: AT })

    expect(queries[0]?.text).toMatch(
      /^update "match_event" set "voided_at" = \$1, "voided_by" = \$2/
    )
    expect(queries[0]?.text).toMatch(/"match_event"\."voided_at" is null\)$/)
    expect(queries[0]?.params.slice(0, 2)).toEqual([AT.toISOString(), "ana"])
    expect(queries[0]?.params.slice(-4)).toEqual([
      ...["group_1", "session_1", "match_1", "event_1"],
    ])
  })

  it("corrects only the minute of the events of that match, voided or not", async () => {
    const { events, queries } = using()

    await events.correctMinutes(ref, [
      { clientEventId: "event_1", minuteS: 300 },
      { clientEventId: "event_2", minuteS: 360 },
    ])

    expect(queries).toHaveLength(2)
    expect(queries[0]?.text).toMatch(
      /^update "match_event" set "minute_s" = \$1, "updated_at" = \$2 where/
    )
    expect(queries[0]?.text).not.toContain("voided")
    expect(queries.map(({ params }) => params)).toEqual([
      [300, expect.anything(), ...Object.values(ref), "event_1"],
      [360, expect.anything(), ...Object.values(ref), "event_2"],
    ])
  })

  const refusing = (constraint: string) => {
    const { db } = databaseAnswering(() => {
      throw Object.assign(new Error("refused"), { code: "23503", constraint })
    })
    return new DrizzleMatchEvents(db)
  }
  const refusedBy = (constraint: string) =>
    refusing(constraint).recordEvent(ref, GOAL, record)

  it("asks for a new session when the account is gone", async () => {
    await expect(
      refusedBy("match_event_created_by_user_id_fk")
    ).rejects.toBeInstanceOf(UnauthenticatedError)
    await expect(
      refusing("match_event_voided_by_user_id_fk").voidEvent(ref, "event_1", {
        voidedBy: "ana",
        voidedAt: AT,
      })
    ).rejects.toBeInstanceOf(UnauthenticatedError)
  })

  it("lets the violation of any other key through", async () => {
    await expect(refusedBy("match_event_other_fk")).rejects.toMatchObject({
      cause: { constraint: "match_event_other_fk" },
    })
  })

  it("completes only a goal of that match that has no assist", async () => {
    const { events, queries } = using()

    await events.saveAssist(ref, "event_1", "bia")

    expect(queries[0]?.text).toMatch(
      /^update "match_event" set "related_player_id" = \$1/
    )
    expect(queries[0]?.text).toMatch(
      /"match_event"\."related_player_id" is null\)$/
    )
    expect(queries[0]?.params[0]).toBe("bia")
    expect(queries[0]?.params.slice(-5)).toEqual([
      "group_1",
      "session_1",
      "match_1",
      "event_1",
      "goal",
    ])
  })
})
