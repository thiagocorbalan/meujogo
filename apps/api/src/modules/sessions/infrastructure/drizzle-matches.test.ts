import { describe, expect, it } from "vitest"
import { databaseAnswering } from "../../../testing/fake-database.js"
import { UnauthenticatedError } from "../../../kernel/domain-error.js"
import { MatchInProgressError } from "../domain/match-errors.js"
import { SessionInProgressError } from "../domain/session-errors.js"
import { DrizzleMatches } from "./drizzle-matches.js"

const session = { groupId: "group_1", sessionId: "session_1" }
const ref = { ...session, matchId: "match_1" }
const AT = new Date("2026-12-29T23:00:00Z")
const LATER = new Date("2026-12-29T23:10:00Z")

const NEW_MATCH = {
  teamAId: "team_1",
  teamBId: "team_2",
  number: 1,
  startedAt: AT,
  participants: [
    { playerId: "ana", teamId: "team_1", role: "goalkeeper" },
    { playerId: "bia", teamId: "team_2", role: "outfield" },
  ],
} as const

function using(answer: (text: string) => unknown[][] = () => []) {
  const { db, queries } = databaseAnswering(answer)
  return { matches: new DrizzleMatches(db), queries }
}

function refusing(constraint: string, code = "23505") {
  return using(() => {
    throw Object.assign(new Error("refused"), { code, constraint })
  }).matches
}

describe("DrizzleMatches: reading (RN-002)", () => {
  it("looks for a match only in its group and session, after its pauses", async () => {
    const { matches, queries } = using()

    await expect(matches.findMatch(ref)).resolves.toBeNull()

    const [pauses, match] = queries
    expect(pauses?.text).toContain(`from "match_pause"`)
    expect(pauses?.params).toEqual(["group_1", "match_1"])
    expect(match?.text).toContain(
      `where ("match"."group_id" = $1 and "match"."session_id" = $2 and "match"."id" = $3)`
    )
    expect(match?.params).toEqual(["group_1", "session_1", "match_1"])
  })

  it("lists the matches and the participations with the same scope", async () => {
    const { matches, queries } = using()

    await matches.listMatches(session)
    await matches.listParticipations(ref)

    expect(queries[0]?.text).toMatch(/order by "match"\."number" asc$/)
    expect(queries.map(({ params }) => params)).toEqual([
      ["group_1", "session_1"],
      ["group_1", "session_1", "match_1"],
    ])
  })
})

describe("DrizzleMatches: writing", () => {
  it("creates the match with who is on the field from the start", async () => {
    const { matches, queries } = using((text) =>
      text.startsWith(`insert into "match" `) ? [["match_1"]] : []
    )

    await expect(matches.startMatch(session, NEW_MATCH)).resolves.toBe(
      "match_1"
    )

    expect(queries[1]?.text).toMatch(/^insert into "match_player" /)
    expect(queries[1]?.params).toEqual([
      ...["group_1", "session_1", "match_1", "team_1", "ana", "goalkeeper", 0],
      ...["group_1", "session_1", "match_1", "team_2", "bia", "outfield", 0],
    ])
  })

  it.each(["match_single_open_idx", "match_session_id_number_unique"])(
    "tells that another match came first (%s)",
    async (constraint) => {
      await expect(
        refusing(constraint).startMatch(session, NEW_MATCH)
      ).rejects.toBeInstanceOf(MatchInProgressError)
    }
  )

  it("tells that the group has another session in progress", async () => {
    await expect(
      refusing("game_session_single_in_progress_idx").startSession(session)
    ).rejects.toBeInstanceOf(SessionInProgressError)
  })

  it("does not take another failure for them", async () => {
    const other = refusing("match_session_fk", "23503")
    await expect(other.startMatch(session, NEW_MATCH)).rejects.not.toThrow(
      MatchInProgressError
    )
    await expect(other.startSession(session)).rejects.not.toThrow(
      SessionInProgressError
    )
  })

  it("saves a pause over the one with the same event", async () => {
    const { matches, queries } = using()

    await matches.savePause(ref, {
      clientEventId: "event_1",
      pausedAt: AT,
      resumedAt: AT,
      resumeReceivedAt: LATER,
    })

    expect(queries[0]?.text).toContain(
      `on conflict ("match_id","client_event_id") do update set`
    )
    expect(queries[0]?.params.slice(0, 3)).toEqual([
      "group_1",
      "match_1",
      "event_1",
    ])
    expect(queries[0]?.text).toMatch(
      /do update set .*"resume_received_at" = \$\d+.* where "match_pause"\."group_id" = \$\d+$/
    )
    expect(queries[0]?.params.at(-1)).toBe("group_1")
  })

  it("starts only the session of the group (RN-002)", async () => {
    const { matches, queries } = using()

    await matches.startSession(session)

    expect(queries[0]?.text).toMatch(
      /^update "game_session" set "status" = \$1.* where \("game_session"\."group_id" = \$\d+ and "game_session"\."id" = \$\d+\)$/
    )
    expect(queries[0]?.params[0]).toBe("in_progress")
    expect(queries[0]?.params.slice(-2)).toEqual(["group_1", "session_1"])
  })

  it("ends the match, and closes only who is on the field", async () => {
    const { matches, queries } = using()

    await matches.endMatch(ref, {
      status: "finished",
      endedAt: LATER,
      endedBy: "ana",
    })
    await matches.closeParticipations(ref, 600)

    const [match, players] = queries
    expect(match?.params.slice(-3)).toEqual(["group_1", "session_1", "match_1"])
    expect(players?.text).toContain(`"match_player"."left_at_s" is null)`)
    // A late pause may take back the time in which somebody entered.
    expect(players?.text).toContain(
      `set "left_at_s" = greatest("match_player"."entered_at_s", $1)`
    )
    expect(players?.params[0]).toBe(600)
  })

  it("changes who is on the field without anybody twice there", async () => {
    const { matches, queries } = using()

    await matches.saveParticipations(ref, {
      removedIds: ["stay_9"],
      changed: [{ id: "stay_1", leftAtS: 300 }],
      entered: [
        {
          playerId: "caio",
          teamId: "team_1",
          role: "outfield",
          enteredAtS: 300,
        },
      ],
    })

    const scope = ["group_1", "session_1", "match_1"]
    const [removed, left, entered] = queries
    expect(removed?.text).toMatch(/^delete from "match_player"/)
    expect(removed?.params).toEqual([...scope, "stay_9"])
    expect(left?.text).toMatch(/^update "match_player" set "left_at_s" = \$1/)
    expect(left?.params[0]).toBe(300)
    expect(left?.params.slice(-4)).toEqual([...scope, "stay_1"])
    expect(entered?.params).toEqual([
      ...scope,
      ...["team_1", "caio", "outfield", 300],
    ])
  })

  it("corrects only the seconds of the stays of that match", async () => {
    const { matches, queries } = using()

    await matches.correctStays(ref, [
      { id: "stay_1", enteredAtS: 300, leftAtS: 360 },
      { id: "stay_2", enteredAtS: 360, leftAtS: null },
    ])

    expect(queries).toHaveLength(2)
    expect(queries[0]?.text).toMatch(
      /^update "match_player" set "entered_at_s" = \$1, "left_at_s" = \$2, "updated_at" = \$3 where/
    )
    expect(queries.map(({ params }) => params)).toEqual([
      [300, 360, expect.anything(), ...Object.values(ref), "stay_1"],
      [360, null, expect.anything(), ...Object.values(ref), "stay_2"],
    ])
  })

  it("keeps who ended the match, and forgets it with the end", async () => {
    const { matches, queries } = using()

    await matches.endMatch(ref, {
      status: "awaiting_tiebreak",
      endedAt: LATER,
      endedBy: "ana",
    })
    await matches.reopenMatch(ref)
    await matches.settleMatch(ref, "team_1")
    await matches.askTiebreak(ref)

    const [ended, reopened, settled, asked] = queries
    expect(ended?.text).toContain(`"ended_by" = `)
    expect(ended?.params).toContain("ana")
    expect(reopened?.text).toMatch(/"ended_at" = \$\d+, "ended_by" = \$\d+/)
    expect(reopened?.params.slice(0, 3)).toEqual(["in_progress", null, null])
    expect(settled?.text).not.toContain("ended_")
    expect(settled?.params.slice(0, 2)).toEqual(["finished", "team_1"])
    expect(asked?.text).not.toContain("ended_")
    expect(asked?.params.slice(0, 2)).toEqual(["awaiting_tiebreak", null])
    for (const { params } of queries) {
      expect(params.slice(-3)).toEqual(["group_1", "session_1", "match_1"])
    }
  })

  it("takes an account deleted meanwhile for a session that is over", async () => {
    const end = {
      status: "finished",
      endedAt: LATER,
      endedBy: "ana",
    } as const
    await expect(
      refusing("match_ended_by_user_id_fk", "23503").endMatch(ref, end)
    ).rejects.toBeInstanceOf(UnauthenticatedError)
    await expect(
      refusing("another_fk", "23503").endMatch(ref, end)
    ).rejects.not.toBeInstanceOf(UnauthenticatedError)
  })
})
