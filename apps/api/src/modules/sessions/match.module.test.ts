import {
  apiErrorSchema,
  matchSchema,
  sessionSchema,
  type Match,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"
import type { SessionStatus } from "./domain/session-status.js"
import type { SessionConfig } from "./domain/session.js"

const FIRST_PAUSE = "0b0f4c0e-3f59-4c55-9a55-0d5c6a1f0a01"
const SECOND_PAUSE = "0b0f4c0e-3f59-4c55-9a55-0d5c6a1f0a02"
const NAMES = ["Amarelo", "Vermelho", "Preto"]

let night: SessionsNight
let store: InMemoryAttendance
let teamA: string
let teamB: string
let teamC: string
let keepers: string[]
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
const at = (second: number) => new Date(NOON.getTime() + second * 1000)
/** The clock of the server, in seconds from noon. */
const goTo = (second: number) => vi.setSystemTime(at(second))

/** Teams of three, two goalkeepers and one in the queue. */
function drawn(config: Partial<SessionConfig> = {}, teamCount = 3): void {
  night.turnInto("drawn", config)
  const ids = NAMES.slice(0, teamCount).map((name, index) => {
    const id = night.newId()
    store.tables.teams.push({
      id,
      sessionId: TONIGHT,
      name: `Time ${name}`,
      colorName: name,
      colorHex: "#1C1426",
      position: index + 1,
    })
    for (let place = 0; place < 3; place++) {
      const playerId = night.register(`${name} ${place}`)
      night.answered(playerId, "confirmed")
      store.tables.members.push({
        groupId: "racha",
        sessionId: TONIGHT,
        teamId: id,
        playerId,
        leftAt: null,
      })
    }
    return id
  })
  teamA = String(ids[0])
  teamB = String(ids[1])
  teamC = String(ids[2])
  keepers = ["Keeper 0", "Keeper 1"].map((name) => {
    const id = night.register(name, { position: "goalkeeper" })
    night.answered(id, "confirmed")
    return id
  })
  queued = night.register("Queued")
  night.answered(queued, "queued", { queuePosition: 1 })
}

type Goalkeepers = InMemoryAttendance["tables"]["setups"][number]["goalkeepers"]

function prepared(goalkeepers: Goalkeepers): void {
  store.tables.setups = [
    {
      groupId: "racha",
      sessionId: TONIGHT,
      firstMatch: { teamAId: teamA, teamBId: teamB },
      goalkeepers,
    },
  ]
}

const inGoal = (side: "a" | "b", playerId: string, replacementId?: string) => ({
  slot: { side },
  playerId,
  ...(replacementId && { replacementId }),
})
const savedGoalkeepers = () =>
  store.tables.setups.flatMap(({ goalkeepers }) =>
    goalkeepers.map(({ playerId }) => playerId)
  )
const membersOf = (teamId: string) =>
  store.tables.members
    .filter((row) => row.teamId === teamId && row.leftAt === null)
    .map(({ playerId }) => playerId)
const memberOf = (teamId: string) => String(membersOf(teamId)[0])
const keeper = (index: number) => String(keepers[index])

const start = (teams: object = {}, account = "mila") =>
  send(account, "POST", "/matches", {
    teamAId: teamA,
    teamBId: teamB,
    ...teams,
  })

async function started(teams: object = {}): Promise<Match> {
  const { status, body } = await start(teams)
  expect(body).toMatchObject({ status: "in_progress" })
  expect(status).toBe(201)
  expect(matchSchema.parse(body)).toEqual(body)
  return body
}

const command = (
  matchId: string,
  path: string,
  body?: object,
  account = "mila"
) => send(account, "POST", `/matches/${matchId}/${path}`, body)
const pause = (id: string, playedS: number, clientEventId = FIRST_PAUSE) =>
  command(id, "pause", { clientEventId, playedS })
const resume = (
  id: string,
  playedS: number,
  pausedForS: number,
  clientEventId = FIRST_PAUSE
) => command(id, "resume", { clientEventId, playedS, pausedForS })
const finish = (id: string, account = "ana") =>
  command(id, "finish", undefined, account)

async function read(id: string): Promise<Match> {
  const { status, body } = await send("pedro", "GET", `/matches/${id}`)
  expect(status).toBe(200)
  expect(matchSchema.parse(body)).toEqual(body)
  return body
}

async function readSession(): Promise<SessionResponse> {
  const { status, body } = await send("pedro", "GET", "")
  expect(status).toBe(200)
  expect(sessionSchema.parse(body)).toEqual(body)
  return body
}

const lineOf = (match: Match, side: "a" | "b", role: string) =>
  match.teams[side].players
    .filter((player) => player.role === role)
    .map(({ id }) => id)

/** Refused, and nothing was written. */
async function expectRefused(
  call: () => ReturnType<typeof send>,
  status: number,
  error: object
) {
  const before = structuredClone(store.tables)
  const response = await call()
  expect(response).toEqual({ status, body: error })
  expect(apiErrorSchema.parse(response.body)).toEqual(response.body)
  expect(store.tables).toEqual(before)
}

const invalid = (field: string, text: string) => ({
  code: "validation_failed",
  message: "Confira os campos e tente de novo.",
  details: { fields: { [field]: [text] } },
})

describe("access to the match (RN-001, RN-002)", () => {
  const PAUSE = { clientEventId: FIRST_PAUSE, playedS: 0 }
  const ROUTES = [
    ["POST", "", 201, () => ({ teamAId: teamC, teamBId: teamA })],
    ["GET", "/:id", 200, () => undefined],
    ["POST", "/:id/pause", 200, () => PAUSE],
    ["POST", "/:id/resume", 200, () => ({ ...PAUSE, pausedForS: 0 })],
    ["POST", "/:id/finish", 200, () => undefined],
  ] as const

  /** A running match, or a finished one when the route starts another. */
  async function ready(path: string): Promise<string> {
    drawn()
    const { id } = await started()
    if (path === "") {
      await finish(id)
      store.tables.matches = store.tables.matches.map((match) => ({
        ...match,
        status: "finished",
      }))
    }
    if (path.endsWith("resume")) await pause(id, 0)
    goTo(600)
    return id
  }

  describe.each(ROUTES)("%s /matches%s", (method, path, success, bodyOf) => {
    it.each([
      [null, 401, "unauthenticated"],
      ["stranger", 404, "not_found"],
      ["pedro", method === "GET" ? 200 : 403, "forbidden"],
      ["mila", success, undefined],
      ["ana", success, undefined],
      ["olga", success, undefined],
    ] as const)("%s receives %i", async (account, status, code) => {
      const id = await ready(path)
      const before = structuredClone(store.tables)

      const response = await send(
        account,
        method,
        `/matches${path.replace(":id", id)}`,
        bodyOf()
      )

      expect(response.status).toBe(status)
      if (status < 300) {
        expect(matchSchema.parse(response.body)).toEqual(response.body)
      } else {
        expect(response.body.code).toBe(code)
        expect(store.tables).toEqual(before)
      }
    })

    it("answers the same 404 to what is of another group or session, unknown or malformed", async () => {
      const id = await ready(path)
      night.schedule(ANOTHER_SESSION, { groupId: "other", status: "drawn" })
      const ofRacha = night.newId()
      night.schedule(ofRacha, { status: "drawn" })
      const before = structuredClone(store.tables)
      const call = (matchId: string, where: object) =>
        send(
          "ana",
          method,
          `/matches${path.replace(":id", matchId)}`,
          bodyOf(),
          where
        )

      const answers = [
        await call(id, { slug: "other" }),
        await call(id, { sessionId: ANOTHER_SESSION }),
        await call(id, { sessionId: UNKNOWN_ID }),
        await call(id, { sessionId: "1" }),
        ...(path === ""
          ? []
          : [
              await call(id, { sessionId: ofRacha }),
              await call(UNKNOWN_ID, {}),
              await call("1", {}),
            ]),
      ]

      for (const answer of answers) {
        expect(answer).toEqual(answers[0])
        expect(answer.status).toBe(404)
      }
      expect(store.tables).toEqual(before)
    })
  })
})

describe("POST /matches (UC-11)", () => {
  it("starts the first match, and with it the session", async () => {
    drawn()
    goTo(5)

    const match = await started()

    expect(match).toMatchObject({
      number: 1,
      startedAt: at(5).toISOString(),
      serverNow: at(5).toISOString(),
      endedAt: null,
      pauses: [],
      durationMin: 10,
      lastFinishedAt: null,
      teams: { a: { id: teamA }, b: { id: teamB } },
    })
    expect(lineOf(match, "a", "outfield")).toEqual(membersOf(teamA))
    expect(lineOf(match, "b", "outfield")).toEqual(membersOf(teamB))
    const session = await readSession()
    expect(session.status).toBe("in_progress")
    expect(session.matches).toEqual([
      {
        id: match.id,
        number: 1,
        status: "in_progress",
        teamAId: teamA,
        teamBId: teamB,
        advancingTeamId: null,
      },
    ])
  })

  it("does not tell the account nor the attributes of the players", async () => {
    drawn()
    const { teams } = await started()
    expect(Object.keys(teams.a.players[0] ?? {})).not.toEqual(
      expect.arrayContaining(["userId"])
    )
    expect(JSON.stringify(teams)).not.toMatch(/skill|pace|avatarKey|userId/)
  })

  it("two taps at once start a single match", async () => {
    drawn()

    const answers = await Promise.all([start(), start({}, "ana")])

    expect(answers.map(({ status }) => status).toSorted()).toEqual([201, 409])
    expect(answers.find(({ status }) => status === 409)?.body).toEqual({
      code: "match_in_progress",
      message: "Já tem uma partida rolando.",
    })
    expect(store.tables.matches).toHaveLength(1)
  })

  it("refuses while the tiebreak is awaited", async () => {
    drawn()
    await finish((await started()).id)
    await expectRefused(() => start({ teamAId: teamC }), 409, {
      code: "match_in_progress",
      message: "Já tem uma partida rolando.",
    })
  })

  it("refuses beyond the planned matches", async () => {
    drawn({}, 2)
    store.tables.sessions = store.tables.sessions.map((session) => ({
      ...session,
      plannedMatches: 1,
    }))
    await finish((await started()).id)
    await expectRefused(start, 409, {
      code: "match_limit_reached",
      message: "As partidas de hoje acabaram. Falta encerrar a sessão.",
    })
  })

  it("refuses a team against itself", async () => {
    drawn()
    await expectRefused(() => start({ teamBId: teamA }), 409, {
      code: "same_team",
      message: "Escolha dois times diferentes.",
    })
  })

  it.each(["teamAId", "teamBId"])(
    "refuses a %s that is not of the session",
    async (field) => {
      drawn()
      await expectRefused(
        () => start({ [field]: UNKNOWN_ID }),
        400,
        invalid(field, "Esse time não é mais deste jogo.")
      )
    }
  )

  it.each<SessionStatus>(["preparing", "closed", "canceled", "voided"])(
    "refuses in a %s session",
    async (status) => {
      drawn()
      night.turnInto(status)
      await expectRefused(start, 409, {
        code: "invalid_transition",
        message: "Isso não dá mais para fazer neste jogo.",
      })
    }
  )

  it("refuses while another session of the group is in progress", async () => {
    drawn()
    night.schedule(ANOTHER_SESSION, { status: "in_progress" })
    await expectRefused(start, 409, {
      code: "session_in_progress",
      message: "Tem um jogo rolando agora.",
    })
  })

  it("starts with a short team, and names the one without anybody", async () => {
    drawn()
    const leave = (playerIds: string[]) => {
      store.tables.members = store.tables.members.map((row) =>
        playerIds.includes(row.playerId) ? { ...row, leftAt: at(0) } : row
      )
    }
    leave(membersOf(teamC))
    await expectRefused(() => start({ teamBId: teamC }), 409, {
      code: "empty_team",
      message: "O Time Preto está sem jogadores.",
      details: { teamName: "Time Preto" },
    })

    leave(membersOf(teamB).slice(1))
    const match = await started()
    expect(match.teams.b.players).toHaveLength(1)
  })

  it("undoes everything when a write fails", async () => {
    drawn()
    prepared([inGoal("a", keeper(0))])
    const before = structuredClone(store.tables)
    store.failOn = "startMatch"
    expect((await start()).status).toBe(500)
    expect(store.tables).toEqual(before)
  })
})

describe("the goalkeepers of a match", () => {
  it("are the ones of the setup, on their sides", async () => {
    drawn()
    prepared([inGoal("a", keeper(0)), inGoal("b", keeper(1))])
    const match = await started()
    expect(lineOf(match, "a", "goalkeeper")).toEqual([keeper(0)])
    expect(lineOf(match, "b", "goalkeeper")).toEqual([keeper(1)])
    expect(match.teams.a.players[0]?.id).toBe(keeper(0))
  })

  it("who cannot be in the goal any more does not enter, nor stays in the setup (RN-053)", async () => {
    drawn()
    prepared([inGoal("a", keeper(0)), inGoal("b", keeper(1))])
    store.tables.answers = store.tables.answers.map((row) =>
      row.playerId === keeper(0) ? { ...row, status: "declined" } : row
    )

    const match = await started()

    expect(lineOf(match, "a", "goalkeeper")).toEqual([])
    expect(lineOf(match, "b", "goalkeeper")).toEqual([keeper(1)])
    expect(savedGoalkeepers()).toEqual([keeper(1)])
  })

  it("a player of a team that waits defends another one, for one match", async () => {
    drawn({}, 3)
    const improvised = memberOf(teamC)
    prepared([inGoal("a", improvised), inGoal("b", keeper(1))])

    const { id, ...match } = await started()

    expect(lineOf({ id, ...match }, "a", "goalkeeper")).toEqual([improvised])
    expect(savedGoalkeepers()).toEqual([improvised, keeper(1)])

    await finish(id)
    expect(savedGoalkeepers()).toEqual([improvised, keeper(1)])
    expect(
      store.tables.participations.every(({ leftAtS }) => leftAtS === null)
    ).toBe(true)
  })

  it("who leaves the line for the goal is on the field once, and the replacement takes the line", async () => {
    drawn({}, 2)
    const improvised = memberOf(teamA)
    prepared([inGoal("a", improvised, queued), inGoal("b", keeper(1))])

    const match = await started()

    expect(lineOf(match, "a", "goalkeeper")).toEqual([improvised])
    expect(lineOf(match, "a", "outfield").toSorted()).toEqual(
      [...membersOf(teamA).slice(1), queued].toSorted()
    )
    const everyone = [...match.teams.a.players, ...match.teams.b.players]
    expect(new Set(everyone.map(({ id }) => id)).size).toBe(everyone.length)

    await finish(match.id)
    expect(savedGoalkeepers()).toEqual([keeper(1)])
    expect(membersOf(teamA)).toContain(improvised)
  })

  it("nobody is in the goal of a group that plays without goalkeepers", async () => {
    drawn({ goalkeeperMode: "none" })
    prepared([inGoal("a", keeper(0))])
    const match = await started()
    expect(lineOf(match, "a", "goalkeeper")).toEqual([])
    expect(lineOf(match, "b", "goalkeeper")).toEqual([])
    expect(savedGoalkeepers()).toEqual([])
  })

  it("still hold in the second match, with other teams", async () => {
    drawn({}, 2)
    prepared([inGoal("a", keeper(0)), inGoal("b", keeper(1))])
    await finish((await started()).id)
    const second = await started({ teamAId: teamB, teamBId: teamA })
    expect(second.number).toBe(2)
    expect(lineOf(second, "a", "goalkeeper")).toEqual([keeper(0)])
    expect(store.tables.setups[0]?.firstMatch).toEqual({
      teamAId: teamA,
      teamBId: teamB,
    })
  })
})

describe("pause and resume (RN-072)", () => {
  let id: string

  beforeEach(async () => {
    drawn()
    ;({ id } = await started())
  })

  it("answers the match with the pause, and later with its end", async () => {
    goTo(60)
    const paused = await pause(id, 60)
    expect(paused.status).toBe(200)
    expect(paused.body.pauses).toEqual([
      {
        clientEventId: FIRST_PAUSE,
        pausedAt: at(60).toISOString(),
        resumedAt: null,
      },
    ])

    goTo(90)
    const resumed = await resume(id, 60, 30)
    expect(resumed.status).toBe(200)
    expect(resumed.body.pauses).toEqual([
      {
        clientEventId: FIRST_PAUSE,
        pausedAt: at(60).toISOString(),
        resumedAt: at(90).toISOString(),
      },
    ])
    expect(matchSchema.parse(resumed.body)).toEqual(resumed.body)
  })

  it("repeating a request changes nothing, not even after the end", async () => {
    goTo(60)
    await pause(id, 60)
    goTo(90)
    await resume(id, 60, 30)
    const { pauses } = await read(id)

    goTo(120)
    expect((await pause(id, 60)).body.pauses).toEqual(pauses)
    expect((await resume(id, 60, 30)).body.pauses).toEqual(pauses)
    await finish(id)
    expect((await pause(id, 60)).status).toBe(200)
    expect((await resume(id, 60, 30)).body.pauses).toEqual(pauses)
  })

  it("a second pause over an open one keeps the first", async () => {
    goTo(60)
    await pause(id, 60)
    goTo(70)
    const { status, body } = await pause(id, 60, SECOND_PAUSE)
    expect(status).toBe(200)
    expect(body.pauses).toHaveLength(1)
    expect(body.pauses[0].clientEventId).toBe(FIRST_PAUSE)
  })

  it("refuses the pause that goes over the limit, and still resumes the last one", async () => {
    const events = Array.from({ length: 100 }, () => night.newId())
    for (const event of events) {
      await pause(id, 0, event)
      if (event !== events.at(-1)) await resume(id, 0, 0, event)
    }
    const last = await resume(id, 0, 0, events.at(-1))
    expect(last.body.pauses).toHaveLength(100)

    await expectRefused(() => pause(id, 0), 409, {
      code: "too_many_pauses",
      message: "Essa partida já teve pausas demais.",
    })
    expect((await pause(id, 0, events[0])).status).toBe(200)
  })

  it("a new request after the end is refused", async () => {
    goTo(60)
    await finish(id)
    await expectRefused(() => pause(id, 60), 409, {
      code: "match_not_running",
      message: "Essa partida já acabou.",
    })
  })

  it.each([
    [
      "pausing ahead of the clock",
      () => pause(id, 500),
      "playedS",
      "Tempo de jogo inválido.",
    ],
    [
      "resuming a pause that nobody made",
      () => resume(id, 10, 5, SECOND_PAUSE),
      "clientEventId",
      "Pausa inválida.",
    ],
    [
      "a pause longer than the time that went by",
      () => resume(id, 60, 5000),
      "pausedForS",
      "Tempo de pausa inválido.",
    ],
  ])("refuses %s", async (_what, call, field, text) => {
    goTo(60)
    if (field === "pausedForS") await pause(id, 60)
    await expectRefused(call, 400, invalid(field, text))
  })

  it("refuses a body that is not of a pause", async () => {
    const { status, body } = await command(id, "pause", { playedS: -1 })
    expect(status).toBe(400)
    expect(Object.keys(body.details.fields).toSorted()).toEqual([
      "clientEventId",
      "playedS",
    ])
  })
})

describe("POST /finish (UC-18, RN-069)", () => {
  it("the moderator waits for the time, which the pauses hold back", async () => {
    drawn({}, 2)
    const { id } = await started()
    goTo(60)
    await pause(id, 60)
    goTo(120)
    await resume(id, 60, 60)

    goTo(600)
    await expectRefused(() => finish(id, "mila"), 403, {
      code: "only_admin_before_time",
      message: "Só o admin pode encerrar antes.",
    })
    goTo(660)
    const { status, body } = await finish(id, "mila")
    expect(status).toBe(200)
    expect(body).toMatchObject({
      status: "finished",
      endedAt: at(660).toISOString(),
      lastFinishedAt: at(660).toISOString(),
    })
  })

  describe("by the moderator, after a pause that only the device says was short", () => {
    const EARLY = {
      code: "only_admin_before_time",
      message: "Só o admin pode encerrar antes.",
    }
    let id: string

    beforeEach(async () => {
      drawn({}, 2)
      ;({ id } = await started())
    })

    it("does not count what went by until the resume arrived", async () => {
      goTo(60)
      await pause(id, 60)
      goTo(600)
      expect((await resume(id, 60, 0)).status).toBe(200)

      await expectRefused(() => finish(id, "mila"), 403, EARLY)
      goTo(1134)
      await expectRefused(() => finish(id, "mila"), 403, EARLY)
      goTo(1135)
      expect((await finish(id, "mila")).status).toBe(200)
    })

    it("still lets the admin end it, with the time that is shown", async () => {
      goTo(60)
      await pause(id, 60)
      goTo(600)
      await resume(id, 60, 0)
      expect((await finish(id, "ana")).body.status).toBe("finished")
      expect(store.tables.participations[0]?.leftAtS).toBe(600)
    })

    it("adds up the short pauses", async () => {
      for (const [index, second] of [100, 200, 300].entries()) {
        const event = night.newId()
        goTo(second)
        await pause(id, second, event)
        goTo(second + 3)
        expect((await resume(id, second, 0, event)).status).toBe(200)
        expect((await read(id)).pauses).toHaveLength(index + 1)
      }
      goTo(603)
      await expectRefused(() => finish(id, "mila"), 403, EARLY)
      goTo(604)
      expect((await finish(id, "mila")).status).toBe(200)
    })

    it("accepts the delay of the network", async () => {
      goTo(60)
      await pause(id, 60)
      goTo(91)
      await resume(id, 60, 30)
      goTo(630)
      expect((await finish(id, "mila")).status).toBe(200)
    })

    it("repeating the resume keeps its first arrival", async () => {
      goTo(60)
      await pause(id, 60)
      goTo(91)
      await resume(id, 60, 30)
      goTo(500)
      await resume(id, 60, 30)
      goTo(630)
      expect((await finish(id, "mila")).status).toBe(200)
    })
  })

  it.each(["ana", "olga"])("%s ends it at any time", async (account) => {
    drawn({}, 2)
    const { id } = await started()
    goTo(30)
    const { body } = await finish(id, account)
    expect(body.status).toBe("finished")
    expect(store.tables.participations.map(({ leftAtS }) => leftAtS)).toEqual(
      store.tables.participations.map(() => 30)
    )
    expect(body.teams.a.players).toHaveLength(3)
  })

  it("ends a paused match when it was paused, for who played", async () => {
    drawn({}, 2)
    const { id } = await started()
    goTo(60)
    await pause(id, 60)
    goTo(100)
    const { body } = await finish(id)
    expect(body).toMatchObject({
      endedAt: at(100).toISOString(),
      pauses: [{ resumedAt: at(100).toISOString() }],
    })
    expect(store.tables.participations[0]?.leftAtS).toBe(60)
    expect(body.teams.b.players).toHaveLength(3)
  })

  it.each([
    [3, "awaiting_tiebreak"],
    [2, "finished"],
  ])("a draw with %i teams is %s (RN-091)", async (teamCount, status) => {
    drawn({}, teamCount)
    const { id } = await started()
    goTo(600)
    const { body } = await finish(id, "mila")
    expect(body.status).toBe(status)
    expect(matchSchema.parse(body)).toEqual(body)
    expect(body.teams.a.players).toHaveLength(3)
  })

  it.each([2, 3])(
    "ending again answers what was saved, also to the moderator (%i teams)",
    async (teamCount) => {
      drawn({}, teamCount)
      const { id } = await started()
      goTo(30)
      await finish(id)
      const before = structuredClone(store.tables)
      const saved = await read(id)

      goTo(40)
      const again = await finish(id, "mila")

      expect(again.status).toBe(200)
      expect(again.body).toEqual({ ...saved, serverNow: at(40).toISOString() })
      expect(store.tables).toEqual(before)
    }
  )

  it("does not end before it started when the clock goes back", async () => {
    drawn({}, 2)
    goTo(10)
    const { id } = await started()
    goTo(0)
    expect((await finish(id)).body.endedAt).toBe(at(10).toISOString())
  })
})

describe("the session between two matches (RN-071)", () => {
  it("tells since when, only while the next match is awaited", async () => {
    drawn({ changeoverEnabled: true }, 2)
    expect((await readSession()).changeover).toBeNull()
    const { id } = await started()
    expect((await readSession()).changeover).toBeNull()
    goTo(600)
    await finish(id)
    goTo(630)
    expect((await readSession()).changeover).toEqual({
      lastFinishedAt: at(600).toISOString(),
      serverNow: at(630).toISOString(),
    })
    await started()
    expect((await readSession()).changeover).toBeNull()
  })

  it("has none with the changeover off, nor while the tiebreak is awaited", async () => {
    drawn({ changeoverEnabled: false }, 2)
    await finish((await started()).id)
    expect((await readSession()).changeover).toBeNull()
    night.turnInto("in_progress", { changeoverEnabled: true })
    store.tables.matches = store.tables.matches.map((match) => ({
      ...match,
      status: "awaiting_tiebreak",
    }))
    expect((await readSession()).changeover).toBeNull()
  })

  it("has none after the last planned match", async () => {
    drawn({ changeoverEnabled: true }, 2)
    store.tables.sessions = store.tables.sessions.map((session) => ({
      ...session,
      plannedMatches: 1,
    }))
    await finish((await started()).id)
    expect((await readSession()).changeover).toBeNull()
  })
})

describe("the queue while a match is open (RN-035)", () => {
  /** Each team misses one player. */
  async function withSpots() {
    drawn()
    const leaving = [teamA, teamB, teamC].map(memberOf)
    store.tables.members = store.tables.members.filter(
      ({ playerId }) => !leaving.includes(playerId)
    )
    return started()
  }
  const promote = (teamId: string) =>
    send("mila", "POST", "/queue/promote", { playerId: queued, teamId })
  const openTeams = async () => {
    const { body } = await send("mila", "GET", "/attendance")
    return body.openSpots.map(({ team }: { team: { id: string } }) => team.id)
  }

  it("only the team that waits has a spot", async () => {
    await withSpots()
    expect(await openTeams()).toEqual([teamC])
    const { status, body } = await promote(teamA)
    expect([status, body.code]).toEqual([409, "invalid_transition"])
    expect((await promote(teamC)).status).toBe(200)
  })

  it("every team has it again after the match", async () => {
    const { id } = await withSpots()
    await finish(id)
    expect(await openTeams()).toEqual([teamC])
    store.tables.matches = store.tables.matches.map((match) => ({
      ...match,
      status: "finished",
    }))
    expect((await openTeams()).toSorted()).toEqual(
      [teamA, teamB, teamC].toSorted()
    )
  })
})
