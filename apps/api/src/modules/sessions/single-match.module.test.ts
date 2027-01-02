import {
  matchSchema,
  sessionSchema,
  type Match,
  type Session,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import { at } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const SINGLE = { matchFormat: "single", plannedMatches: 1 }
const SHORT = { matchFormat: "short", plannedMatches: 6 }
const LIMIT_REACHED = { code: "match_limit_reached" }

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const team = (index: number) => String(teamIds[index])

/** A game of 60 min, with matches of 10 and somebody in the queue. */
function drawn(teamCount = 2): void {
  ;({ teamIds } = night.drawTeams({}, teamCount))
  store.tables.teams = store.tables.teams.map((row, index) => ({
    ...row,
    colorHex: `#00000${String(index)}`,
  }))
}

const choose = (matchFormat?: string, account = "mila") =>
  night.send(account, "PUT", "/setup", {
    goalkeepers: [],
    firstMatch: { teamAId: team(0), teamBId: team(1) },
    matchFormat,
  })

async function read(): Promise<Session> {
  const { status, body } = await night.send("pedro", "GET", "")
  expect(status).toBe(200)
  expect(sessionSchema.parse(body)).toEqual(body)
  return body
}

const start = () =>
  night.send("mila", "POST", "/matches", {
    teamAId: team(0),
    teamBId: team(1),
  })

async function started(): Promise<Match> {
  const { status, body } = await start()
  expect(status).toBe(201)
  expect(matchSchema.parse(body)).toEqual(body)
  return body
}

const finish = (id: string) =>
  night.send("mila", "POST", `/matches/${id}/finish`)

const formTeam = () =>
  night.send("mila", "POST", "/teams", {
    vest: { name: "Azul", hex: "#2F6FD6" },
    position: 3,
    enteringPlayerIds: night.queue().slice(0, 3),
  })

/** Refused, and nothing was written. */
async function expectRefused(
  call: () => ReturnType<typeof choose>,
  status: number,
  error: object
) {
  const before = structuredClone(store.tables)
  expect(await call()).toMatchObject({ status, body: error })
  expect(store.tables).toEqual(before)
}

describe("choosing the format (RN-241, UC-10)", () => {
  it("plans a single match, and every member reads it", async () => {
    drawn()

    expect(await choose("single")).toMatchObject({ status: 200, body: SINGLE })

    expect(await read()).toMatchObject(SINGLE)
  })

  it.each([["short"], [undefined]])(
    "counts the short matches again when it comes as %s",
    async (matchFormat) => {
      drawn()
      await choose("single")

      expect(await choose(matchFormat)).toMatchObject({
        status: 200,
        body: SHORT,
      })

      expect(await read()).toMatchObject(SHORT)
    }
  )

  it("refuses a single match with three teams", async () => {
    drawn(3)

    await expectRefused(() => choose("single"), 409, {
      code: "single_match_needs_two_teams",
      message: "Só dá para jogar uma partida só com 2 times.",
    })
  })

  it.each([
    [null, 401, "unauthenticated"],
    ["pedro", 403, "forbidden"],
    ["stranger", 404, "not_found"],
  ])("answers %s with %i", async (account, status, code) => {
    drawn()

    await expectRefused(
      () =>
        night.send(account, "PUT", "/setup", {
          goalkeepers: [],
          firstMatch: { teamAId: team(0), teamBId: team(1) },
          matchFormat: "single",
        }),
      status,
      { code }
    )
  })

  it("does not change after the first match starts", async () => {
    drawn()
    await choose("single")
    const { id } = await started()

    const LOCKED = { code: "goalkeepers_locked" }
    await expectRefused(() => choose("short"), 409, LOCKED)
    vi.setSystemTime(at(3600))
    await finish(id)
    await expectRefused(() => choose("short"), 409, LOCKED)
  })
})

describe("what undoes the setup brings the short matches back (RN-048, RN-241)", () => {
  const idsOf = (players: { id: string }[]) => players.map(({ id }) => id)

  async function drawOnScreen(body: object = {}) {
    const preview = { mode: "balanced", ...body }
    const response = await night.send("mila", "POST", "/draw/preview", preview)
    const { teams, queue, attendanceVersion } = response.body as {
      teams: { players: { id: string }[] }[]
      queue: { id: string }[]
      attendanceVersion: string
    }
    return {
      teams: teams.map(({ players }) => idsOf(players)),
      queue: idsOf(queue),
      attendanceVersion,
    }
  }

  const save = (screen: object) => night.send("mila", "PUT", "/draw", screen)

  it.each([
    ["drawing again", 2, async () => save(await drawOnScreen())],
    [
      "drawing a third team",
      3,
      async () => {
        night.enqueue(["Two", "Three"])
        return save(await drawOnScreen())
      },
    ],
    [
      "moving a player to the queue",
      2,
      async () => {
        const { attendanceVersion } = await drawOnScreen()
        const [first = "", ...others] = night.membersOf(team(0))
        return save({
          teams: [[...others, ...night.queue()], night.membersOf(team(1))],
          queue: [first],
          attendanceVersion,
        })
      },
    ],
    [
      "opening the attendance again",
      0,
      () => night.send("mila", "POST", "/reopen"),
    ],
  ])("%s", async (_what, teamCount, undo) => {
    drawn()
    await choose("single")

    expect(await undo()).toMatchObject({ status: 200, body: SHORT })

    const session = await read()
    expect(session).toMatchObject(SHORT)
    expect(session.teams).toHaveLength(teamCount)
  })
})

describe("the night of a single match (RN-241)", () => {
  it("lasts the whole game, and the moderator does not end it before", async () => {
    drawn()
    await choose("single")

    const { id, durationMin } = await started()

    expect(durationMin).toBe(60)
    vi.setSystemTime(at(3599))
    await expectRefused(() => finish(id), 403, {
      code: "only_admin_before_time",
    })
    vi.setSystemTime(at(3600))
    expect(await finish(id)).toMatchObject({
      status: 200,
      body: { status: "finished", durationMin: 60 },
    })
  })

  it("has no third team, even during the match", async () => {
    drawn()
    night.enqueue(["Two", "Three"])
    await choose("single")
    await started()

    await expectRefused(formTeam, 409, LIMIT_REACHED)
  })

  it.each([
    ["a victory", 0],
    ["a draw", undefined],
  ])("after %s, only the end of the session is left", async (_end, winner) => {
    drawn()
    night.enqueue(["Two", "Three"])
    await choose("single")
    const matchId = await night.play(
      teamIds,
      winner === undefined ? undefined : team(winner)
    )

    const next = await night.send("mila", "GET", "/next-match")
    expect(next.body).toMatchObject({
      ...{ step: "limit_reached", suggestion: null },
      ...{ rotation: null, newTeam: null },
    })
    await expectRefused(start, 409, LIMIT_REACHED)
    await expectRefused(formTeam, 409, LIMIT_REACHED)
    const rotation = {
      leavingPlayerIds: night.membersOf(team(1)).slice(0, 1),
      enteringPlayerIds: night.queue().slice(0, 1),
    }
    await expectRefused(
      () => night.send("ana", "POST", `/matches/${matchId}/rotation`, rotation),
      409,
      { code: "invalid_transition" }
    )
    const choice = { teamId: team(1), currentTeamId: null }
    await expectRefused(
      () => night.send("mila", "PUT", `/matches/${matchId}/queue-team`, choice),
      409,
      { code: "invalid_transition" }
    )
    expect((await night.closeSession("mila")).status).toBe(200)
  })

  it("gives the champion three points, and counts the ELO once", async () => {
    drawn()
    await choose("single")
    await night.play(teamIds, team(0))

    const { body } = await night.closeSession("mila")

    expect(body.result).toMatchObject({
      champions: [team(0)],
      standings: [
        { teamId: team(0), position: 1, points: 3, matches: 1 },
        { teamId: team(1), position: 2, points: 0, matches: 1 },
      ],
    })
    const deltas = body.result.elo.map(({ delta }: { delta: number }) => delta)
    expect(deltas).toEqual([16, 16, 16, -16, -16, -16])
  })

  it("has two champions after a draw", async () => {
    drawn()
    await choose("single")
    await night.play(teamIds)

    const { body } = await night.closeSession("mila")

    expect(body.result.champions.toSorted()).toEqual(teamIds.toSorted())
    expect(body.result.standings).toMatchObject([
      { position: 1, points: 1 },
      { position: 1, points: 1 },
    ])
    for (const { delta } of body.result.elo) expect(delta).toBeCloseTo(0)
  })
})

it("the short matches keep their own time and their number (CALC-01)", async () => {
  drawn()
  await choose("short")

  expect((await started()).durationMin).toBe(10)
  expect((await read()).plannedMatches).toBe(6)
})
