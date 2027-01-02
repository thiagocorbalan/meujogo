import { expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { DrizzleDayRanking } from "./drizzle-day-ranking.js"

const ref = { groupId: "group_1", sessionId: "session_1" }
const SCOPE = ["group_1", "session_1"]

it("reads the stays of the session of the group in one statement, as they were recorded", async () => {
  const { db, queries } = databaseAnswering(() => [
    ["match_1", "ana", "team_1", "outfield", 0, 300],
    ["match_2", "ana", "team_1", "goalkeeper", 0, 600],
  ])

  await expect(
    new DrizzleDayRanking(db).listSessionStays(ref)
  ).resolves.toEqual([
    {
      ...{ matchId: "match_1", playerId: "ana", teamId: "team_1" },
      ...{ role: "outfield", enteredAtS: 0, leftAtS: 300 },
    },
    {
      ...{ matchId: "match_2", playerId: "ana", teamId: "team_1" },
      ...{ role: "goalkeeper", enteredAtS: 0, leftAtS: 600 },
    },
  ])

  expect(queries).toHaveLength(1)
  expect(queries[0]?.params).toEqual(SCOPE)
  expect(queries[0]?.text).toContain(
    `where ("match_player"."group_id" = $1 and "match_player"."session_id" = $2)`
  )
  expect(queries[0]?.text).toMatch(
    /order by "match_player"\."created_at" asc, "match_player"\."id" asc$/
  )
})

it("reads in one statement only the events that count, without the voided ones, by match", async () => {
  const row = (clientEventId: string, type: string, payload: object) => [
    ...[clientEventId, type, 60, "team_1", "ana", null, payload],
    ...["mila", null, null],
  ]
  const { db, queries } = databaseAnswering(() => [
    ["match_1", ...row("e1", "goal", { isPenalty: true })],
    ["match_2", ...row("e2", "own_goal", {})],
    ["match_1", ...row("e3", "missed_penalty", { result: "off_target" })],
  ])

  const events = await new DrizzleDayRanking(db).listSessionEvents(ref)

  expect([...events.keys()]).toEqual(["match_1", "match_2"])
  expect(events.get("match_1")).toMatchObject([
    { clientEventId: "e1", type: "goal", isPenalty: true, isVoided: false },
    { clientEventId: "e3", type: "missed_penalty", result: "off_target" },
  ])
  expect(events.get("match_2")).toMatchObject([
    { clientEventId: "e2", type: "own_goal" },
  ])
  expect(queries).toHaveLength(1)
  expect(queries[0]?.params).toEqual([
    ...SCOPE,
    ...["goal", "own_goal", "missed_penalty"],
  ])
  expect(queries[0]?.text).toContain(
    `where ("match_event"."group_id" = $1 and "match_event"."session_id" = $2`
  )
  expect(queries[0]?.text).toContain(`"match_event"."voided_at" is null`)
  expect(queries[0]?.text).toMatch(
    /order by "match_event"\."created_at" asc, "match_event"\."id" asc$/
  )
})

it("reads in one statement the pauses of the matches of the session, by match", async () => {
  const { db, queries } = databaseAnswering(() => [
    ["match_1", "p1", "2026-12-29 23:01:00+00", "2026-12-29 23:02:00+00"],
    ["match_1", "p2", "2026-12-29 23:05:00+00", null],
  ])

  const pauses = await new DrizzleDayRanking(db).listSessionPauses(ref)

  expect([...pauses]).toEqual([
    [
      "match_1",
      [
        {
          ...{ clientEventId: "p1", pausedAt: Date.UTC(2026, 11, 29, 23, 1) },
          resumedAt: Date.UTC(2026, 11, 29, 23, 2),
        },
        {
          ...{ clientEventId: "p2", pausedAt: Date.UTC(2026, 11, 29, 23, 5) },
          resumedAt: null,
        },
      ],
    ],
  ])
  expect(queries).toHaveLength(1)
  expect(queries[0]?.params).toEqual(SCOPE)
  expect(queries[0]?.text).toContain(
    `where ("match_pause"."group_id" = $1 and "match"."session_id" = $2)`
  )
})

it("reads all the previous nights in four statements, by session and in the order of the matches", async () => {
  const time = "2026-12-29 23:00:00+00"
  const stay = (matchId: string) => [
    ...[matchId, "ana", "team_1", "outfield", 0, 600],
  ]
  const { db, queries } = databaseAnswering((text) => {
    if (text.includes(`from "match_player"`)) {
      return [stay("match_1"), stay("match_3"), stay("match_2")]
    }
    if (text.includes(`from "match_pause"`)) return []
    if (text.includes(`from "match_event"`)) {
      return [
        ...[["match_3", "e1", "own_goal", 60, "team_1", "ana", null, {}]],
      ].map((row) => [...row, "mila", null, null])
    }
    return [
      ["match_3", "last", "team_1", "team_2", time, time],
      ["match_1", "first", "team_3", "team_4", time, time],
      ["match_2", "first", "team_4", "team_3", time, time],
    ]
  })

  const nights = await new DrizzleDayRanking(db).listPreviousNights(ref)

  expect(
    nights.map(({ matches, stays }) => [
      matches.map(({ id }) => id),
      stays.map(({ matchId }) => matchId),
    ])
  ).toEqual([
    [["match_3"], ["match_3"]],
    [
      ["match_1", "match_2"],
      ["match_1", "match_2"],
    ],
  ])
  expect(nights[0]?.events.get("match_3")).toMatchObject([
    { clientEventId: "e1", type: "own_goal" },
  ])
  expect(queries).toHaveLength(4)
  for (const { text, params } of queries) {
    expect(params.slice(0, 2)).toEqual(["group_1", "group_1"])
    expect(text).toContain(`"game_session"."group_id" = $2`)
  }
  expect(queries.at(-1)?.text).toContain(`"match_event"."voided_at" is null`)
})
