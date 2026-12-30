import {
  apiErrorSchema,
  nextMatchSchema,
  type NextMatch,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"
import type { SessionConfig } from "./domain/session.js"

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]
let queued: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const send = (...args: Parameters<SessionsNight["send"]>) => night.send(...args)
const team = (index: number) => String(teamIds[index])
const members = (index: number) => night.membersOf(team(index))
const idsOf = (items: readonly { id: string }[] = []) =>
  items.map(({ id }) => id)

function drawn(config: Partial<SessionConfig> = {}, teamCount = 2): void {
  ;({ teamIds, queued } = night.drawTeams(config, teamCount))
}

function planned(plannedMatches: number): void {
  store.tables.sessions = store.tables.sessions.map((session) => ({
    ...session,
    plannedMatches,
  }))
}

async function read(account = "mila"): Promise<NextMatch> {
  const { status, body } = await send(account, "GET", "/next-match")
  expect(status).toBe(200)
  expect(nextMatchSchema.parse(body)).toEqual(body)
  return body
}

const start = () =>
  send("mila", "POST", "/matches", { teamAId: team(0), teamBId: team(1) })
/** By default, with who is in front of the queue now. */
const rotate = (
  matchId: string,
  leavingPlayerIds: string[],
  {
    account = "ana",
    enteringPlayerIds = night.queue().slice(0, leavingPlayerIds.length),
  } = {}
) =>
  send(account, "POST", `/matches/${matchId}/rotation`, {
    leavingPlayerIds,
    enteringPlayerIds,
  })
const chooseTeam = (
  matchId: string,
  teamId: string,
  currentTeamId: string | null = null
) =>
  send("mila", "PUT", `/matches/${matchId}/queue-team`, {
    teamId,
    currentTeamId,
  })

/** Refused, and nothing was written. */
async function expectRefused(
  call: () => ReturnType<typeof send>,
  status: number,
  error: object
) {
  const before = structuredClone(store.tables)
  const response = await call()
  expect(response).toMatchObject({ status, body: error })
  expect(apiErrorSchema.parse(response.body)).toEqual(response.body)
  expect(store.tables).toEqual(before)
}

const ALREADY_APPLIED = {
  code: "rotation_already_applied",
  message: "O rodízio dessa partida já foi feito.",
}

describe("access to what comes between two matches (RN-001, RN-002)", () => {
  const vest = { name: "Azul", hex: "#2F6FD6" }
  const routes = [
    ["GET", "/next-match", undefined, "player"],
    [
      "POST",
      "/teams",
      { vest, position: 3, enteringPlayerIds: [UNKNOWN_ID] },
      "moderator",
    ],
    [
      "POST",
      "/matches/:id/tiebreak",
      { action: "advance", teamId: UNKNOWN_ID },
      "moderator",
    ],
    [
      "PUT",
      "/matches/:id/queue-team",
      { teamId: UNKNOWN_ID, currentTeamId: null },
      "moderator",
    ],
    [
      "POST",
      "/matches/:id/rotation",
      { leavingPlayerIds: [UNKNOWN_ID], enteringPlayerIds: [UNKNOWN_ID] },
      "admin",
    ],
  ] as const
  const BELOW = {
    player: null,
    moderator: "pedro",
    admin: "mila",
  }

  it.each(routes)(
    "%s %s answers 401, 403 below its role, and one 404 for every other group",
    async (method, path, body, role) => {
      drawn()
      const matchId = await night.play(teamIds, team(0))
      night.schedule(ANOTHER_SESSION, { groupId: "other" })
      const call =
        (account: string | null, where: object = {}, id = matchId) =>
        () =>
          send(account, method, path.replace(":id", id), body, where)

      await expectRefused(call(null), 401, { code: "unauthenticated" })
      const below = BELOW[role]
      if (below) await expectRefused(call(below), 403, { code: "forbidden" })
      const elsewhere = [
        call("stranger"),
        call("ana", { slug: "other" }),
        call("ana", { sessionId: ANOTHER_SESSION }),
        call("ana", { sessionId: UNKNOWN_ID }),
        ...(path.includes(":id") ? [call("ana", {}, UNKNOWN_ID)] : []),
      ]
      for (const attempt of elsewhere) {
        await expectRefused(attempt, 404, { code: "not_found" })
      }
    }
  )
})

describe("GET /next-match", () => {
  it("awaits nothing before the first match nor during one", async () => {
    drawn()
    const nothing = {
      step: null,
      suggestion: null,
      waitingTeams: [],
      rotation: null,
      changeoverEndsAt: null,
      missingGoalkeeperSlots: [],
    }
    expect(await read()).toMatchObject({ ...nothing, lastMatchId: null })
    const { body } = await start()
    expect(await read()).toMatchObject({ ...nothing, lastMatchId: body.id })
  })

  it("suggests the teams with the reason and who waits, and does not touch the queue (RN-097)", async () => {
    drawn({}, 3)
    const lastMatchId = await night.play(teamIds, team(0))

    const next = await read()

    expect(next).toMatchObject({
      step: "ready",
      lastMatchId,
      suggestion: { reason: "loser_leaves" },
      rotation: null,
    })
    const { teamA, teamB } = next.suggestion ?? {}
    expect([teamA?.id, teamB?.id].toSorted()).toEqual(
      [team(0), team(2)].toSorted()
    )
    expect(idsOf(next.waitingTeams)).toEqual([team(1)])
    expect(idsOf(next.queue)).toEqual([queued])
  })

  it("the operator may start other teams than the suggested ones (RN-092)", async () => {
    drawn({}, 3)
    await night.play(teamIds, team(0))
    const { status } = await send("mila", "POST", "/matches", {
      teamAId: team(1),
      teamBId: team(2),
    })
    expect(status).toBe(201)
  })

  it("tells the player only what the session shows", async () => {
    drawn()
    await night.play(teamIds, team(0))
    const next = await read("pedro")
    expect(next.rotation?.canLeave).toHaveLength(3)
    expect(JSON.stringify(next)).not.toMatch(/skill|pace|fieldPosition|userId/)
  })

  it("tells the goals that nobody defends", async () => {
    drawn()
    await night.play(teamIds, team(0))
    const sides = [{ side: "a" }, { side: "b" }]
    expect((await read()).missingGoalkeeperSlots).toEqual(sides)

    night.turnInto("in_progress", { goalkeeperMode: "per_team" })
    expect((await read()).missingGoalkeeperSlots).toEqual(
      teamIds.map((teamId) => ({ teamId }))
    )
    night.turnInto("in_progress", { goalkeeperMode: "none" })
    expect((await read()).missingGoalkeeperSlots).toEqual([])
  })

  it("the changeover has an end, and stops nobody from starting (RN-071)", async () => {
    drawn({ changeoverEnabled: true, leftoverPolicy: "substitution_only" })
    await night.play(teamIds, team(0))
    expect((await read()).changeoverEndsAt).toBe(
      new Date(NOON.getTime() + 120_000).toISOString()
    )
    expect((await start()).status).toBe(201)
  })

  it("asks nothing after the last planned match", async () => {
    drawn()
    planned(1)
    const matchId = await night.play(teamIds, team(0))
    night.enqueue(["Two", "Three"])

    expect(await read()).toMatchObject({
      step: "limit_reached",
      suggestion: null,
      rotation: null,
      newTeam: null,
    })
    await expectRefused(() => rotate(matchId, members(1).slice(0, 1)), 409, {
      code: "invalid_transition",
    })
  })
})

describe("POST /rotation (RN-095, RN-096)", () => {
  it("shows who enters and asks for as many of the losing team", async () => {
    drawn()
    const [second] = night.enqueue(["Second"])
    await night.play(teamIds, team(0))

    const { step, rotation } = await read()

    expect(step).toBe("leaving")
    expect(rotation).toMatchObject({
      team: { id: team(1) },
      canChangeTeam: false,
      leavingCount: 2,
    })
    expect(idsOf(rotation?.entering)).toEqual([queued, second])
    expect(idsOf(rotation?.canLeave)).toEqual(members(1))
  })

  it("changes places, and the next match is born with the new team", async () => {
    drawn()
    const [second = ""] = night.enqueue(["Second"])
    const matchId = await night.play(teamIds, team(0))
    const [a = "", b = "", c = ""] = members(1)

    const { status, body } = await rotate(matchId, [c, a])

    expect(status).toBe(200)
    expect(body).toMatchObject({ step: "ready", rotation: null })
    expect(members(1)).toEqual([b, queued, second])
    expect(night.queue()).toEqual([c, a])
    expect(store.tables.moves).toEqual([
      expect.objectContaining({ matchId, playerInId: queued, playerOutId: c }),
      expect.objectContaining({ matchId, playerInId: second, playerOutId: a }),
    ])
    const next = await start()
    expect(idsOf(next.body.teams.b.players).toSorted()).toEqual(
      [b, queued, second].toSorted()
    )
  })

  it("repeating the choice changes nothing, even after the next match started", async () => {
    drawn()
    night.enqueue(["Second"])
    const matchId = await night.play(teamIds, team(0))
    const [a = "", b = "", c = ""] = members(1)
    const enteringPlayerIds = night.queue()
    await rotate(matchId, [a, b])
    const saved = structuredClone(store.tables)

    const again = await rotate(matchId, [b, a], { enteringPlayerIds })
    expect(again.status).toBe(200)
    expect(store.tables).toEqual(saved)
    for (const another of [
      () => rotate(matchId, [a, c], { enteringPlayerIds }),
      () => rotate(matchId, [a, b], { enteringPlayerIds: [queued, c] }),
    ]) {
      await expectRefused(another, 409, ALREADY_APPLIED)
    }

    await start()
    expect(await rotate(matchId, [a, b], { enteringPlayerIds })).toMatchObject({
      status: 200,
      body: { step: null },
    })
  })

  it("refuses an old count, and who is not in the team", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    const [a = "", b = ""] = members(1)

    await expectRefused(() => rotate(matchId, [a, b]), 409, {
      code: "wrong_leaving_count",
      message: "Escolha 1 para sair.",
      details: { leavingCount: 1 },
    })
    for (const outsider of [String(members(0)[0]), queued, UNKNOWN_ID]) {
      await expectRefused(() => rotate(matchId, [outsider]), 400, {
        details: {
          fields: {
            leavingPlayerIds: [
              "Escolha só quem está no time que recebe a fila.",
            ],
          },
        },
      })
    }
  })

  it("refuses when the queue is not the one that the person saw", async () => {
    drawn()
    const [second = ""] = night.enqueue(["Second"])
    const matchId = await night.play(teamIds, team(0))
    const leaving = members(1).slice(0, 2)
    for (const seen of [[queued], [second, queued], [queued, UNKNOWN_ID]]) {
      await expectRefused(
        () => rotate(matchId, leaving, { enteringPlayerIds: seen }),
        409,
        {
          code: "entering_players_changed",
          message: "Quem entra mudou. Confira de novo.",
        }
      )
    }
  })

  it("two admins at once apply only one choice", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    const [a = "", b = ""] = members(1)

    const answers = await Promise.all([
      rotate(matchId, [a]),
      rotate(matchId, [b], { account: "olga" }),
    ])

    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409])
    expect(store.tables.moves).toHaveLength(1)
    expect(members(1)).toHaveLength(3)
  })

  it("who is injured or inactive stays in the queue, without a place in the team", async () => {
    drawn()
    store.tables.players = store.tables.players.map((player) =>
      player.id === queued ? { ...player, registration: "injured" } : player
    )
    const [inactive] = night.enqueue(["Gone"], { registration: "inactive" })
    const [fit] = night.enqueue(["Fit"])
    await night.play(teamIds, team(0))

    const { queue, rotation } = await read()

    expect(idsOf(queue)).toEqual([queued, inactive, fit])
    expect(idsOf(rotation?.entering)).toEqual([fit])
  })

  it("a late choice about an earlier match does not reach the last one", async () => {
    drawn()
    const answers = store.tables.answers
    store.tables.answers = answers.filter(({ status }) => status !== "queued")
    const earlier = await night.play(teamIds)
    await night.play(teamIds)
    store.tables.answers = answers

    await expectRefused(
      () => chooseTeam(earlier, team(1)),
      409,
      ALREADY_APPLIED
    )
    night.score(String((await read()).lastMatchId), team(0))
    await expectRefused(
      () => rotate(earlier, members(1).slice(0, 1)),
      409,
      ALREADY_APPLIED
    )
  })

  it("who became a goalkeeper leaves the team without going to the queue", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    const [leaving = ""] = members(1)
    store.tables.players = store.tables.players.map((player) =>
      player.id === leaving ? { ...player, position: "goalkeeper" } : player
    )

    expect((await rotate(matchId, [leaving])).status).toBe(200)

    expect(night.queue()).toEqual([])
    expect(
      store.tables.answers.find(({ playerId }) => playerId === leaving)?.status
    ).toBe("confirmed")
  })

  it("undoes everything when a write fails", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    store.failOn = "saveMoves"
    await expectRefused(() => rotate(matchId, members(1).slice(0, 1)), 500, {})
  })

  it("a corrected score changes who leaves, and never reopens what was applied", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    night.score(matchId, team(1))
    expect((await read()).step).toBe("queue_team")
    night.score(matchId, team(1))
    expect((await read()).rotation?.team.id).toBe(team(0))

    await rotate(matchId, members(0).slice(0, 1))
    night.score(matchId, team(0))
    expect((await read()).step).toBe("ready")
  })
})

describe("PUT /queue-team (RN-095)", () => {
  it("asks for the team after a draw, and changes it until the rotation", async () => {
    drawn()
    const matchId = await night.play(teamIds)
    expect(await read()).toMatchObject({ step: "queue_team", rotation: null })
    await expectRefused(() => rotate(matchId, members(0).slice(0, 1)), 409, {
      code: "queue_team_missing",
      message: "Escolha primeiro em qual time a fila entra.",
    })

    for (const [index, teamId] of teamIds.entries()) {
      const current = teamIds[index - 1] ?? null
      expect(await chooseTeam(matchId, teamId, current)).toMatchObject({
        status: 200,
        body: {
          step: "leaving",
          rotation: { team: { id: teamId }, canChangeTeam: true },
        },
      })
    }
    await rotate(matchId, members(1).slice(0, 1))
    await expectRefused(
      () => chooseTeam(matchId, team(0), team(1)),
      409,
      ALREADY_APPLIED
    )
  })

  it("does not write over what another operator chose meanwhile", async () => {
    drawn()
    const matchId = await night.play(teamIds)
    await chooseTeam(matchId, team(0))

    await expectRefused(() => chooseTeam(matchId, team(1)), 409, {
      code: "queue_team_changed",
      message: "Outra pessoa já escolheu o time que recebe a fila.",
    })
    expect((await chooseTeam(matchId, team(0))).status).toBe(200)
    expect((await read()).rotation?.team.id).toBe(team(0))
  })

  it("refuses a team of another match, and any team when the score chose it", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    await expectRefused(() => chooseTeam(matchId, team(0)), 409, {
      code: "invalid_transition",
    })
    await expectRefused(() => chooseTeam(matchId, UNKNOWN_ID), 400, {
      details: { fields: { teamId: ["Esse time não jogou essa partida."] } },
    })
  })
})

describe("starting with a rotation to do (RN-096)", () => {
  const PENDING = {
    code: "rotation_pending",
    message: "Falta escolher quem sai.",
  }

  it("is refused until the team and who leaves are chosen", async () => {
    drawn()
    const matchId = await night.play(teamIds)
    await expectRefused(start, 409, PENDING)
    await chooseTeam(matchId, team(1))
    await expectRefused(start, 409, PENDING)
    await rotate(matchId, members(1).slice(0, 1))
    expect((await start()).status).toBe(201)
  })

  it("at the same time as the rotation, never starts with the old team", async () => {
    drawn()
    const matchId = await night.play(teamIds, team(0))
    const [leaving = ""] = members(1)

    const [started, rotated] = await Promise.all([
      start(),
      rotate(matchId, [leaving]),
    ])

    expect(rotated.status).toBe(200)
    if (started.status === 201) {
      expect(idsOf(started.body.teams.b.players)).not.toContain(leaving)
    } else {
      expect(started).toEqual({ status: 409, body: PENDING })
    }
  })

  it.each([
    ["the queue is empty", {}, true],
    [
      "the group does not rotate",
      { leftoverPolicy: "substitution_only" },
      false,
    ],
  ] as const)(
    "has nothing to wait for when %s",
    async (_why, config, empty) => {
      drawn(config)
      if (empty) {
        store.tables.answers = store.tables.answers.filter(
          ({ status }) => status !== "queued"
        )
      }
      await night.play(teamIds, team(0))
      expect((await start()).status).toBe(201)
    }
  )
})
