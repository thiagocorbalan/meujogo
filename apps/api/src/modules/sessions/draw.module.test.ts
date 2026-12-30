import {
  apiErrorSchema,
  attendanceResponseSchema,
  drawPreviewResponseSchema,
  notEnoughPlayersErrorSchema,
  sessionSchema,
  type DrawPreviewResponse,
  type Session as SessionResponse,
} from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  UNKNOWN_ID,
  type StoredPlayer,
} from "../../testing/sessions-night.js"
import type { AttendanceStatus } from "./domain/attendance.js"
import { DRAW_LIMIT, MOVE_LIMIT } from "./presentation/draw-preview-throttle.js"

const INVALID = { status: 400, body: { code: "validation_failed" } }
const CHANGED = {
  status: 409,
  body: {
    code: "attendance_changed",
    message: "A presença ou os times mudaram. Sorteia de novo.",
  },
}

let night: SessionsNight
let store: InMemoryAttendance

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const turnInto = (...args: Parameters<SessionsNight["turnInto"]>) =>
  night.turnInto(...args)
const send = (...args: Parameters<SessionsNight["send"]>) => night.send(...args)
const register = (extra: Partial<StoredPlayer> = {}) =>
  night.register("Player", extra)

function answered(
  playerId: string,
  status: AttendanceStatus,
  queuePosition: number | null = null
): string {
  night.answered(playerId, status, { queuePosition })
  return playerId
}

const confirm = (amount: number, extra: Partial<StoredPlayer> = {}) =>
  Array.from({ length: amount }, () => answered(register(extra), "confirmed"))
const enqueue = (amount: number, extra: Partial<StoredPlayer> = {}) =>
  Array.from({ length: amount }, (_, index) =>
    answered(register(extra), "queued", index + 1)
  )

interface OnScreen {
  teams: readonly (readonly string[])[]
  queue: readonly string[]
  attendanceVersion: string
}

const requestPreview = (body: object = {}, account = "mila") =>
  send(account, "POST", "/draw/preview", { mode: "balanced", ...body })
const save = (screen: OnScreen, account = "mila") =>
  send(account, "PUT", "/draw", screen)
const reopen = (account = "mila") => send(account, "POST", "/reopen")
const mark = (playerId: string, status: AttendanceStatus) =>
  send("mila", "PUT", `/attendance/${playerId}`, { status })

async function preview(
  body: object = {},
  account = "mila"
): Promise<DrawPreviewResponse> {
  const response = await requestPreview(body, account)
  expect(response.status).toBe(200)
  expect(drawPreviewResponseSchema.parse(response.body)).toEqual(response.body)
  return response.body
}

async function readSession(account = "pedro"): Promise<SessionResponse> {
  const { status, body } = await send(account, "GET", "")
  expect(status).toBe(200)
  expect(sessionSchema.parse(body)).toEqual(body)
  return body
}

const idsOf = (players: readonly { id: string }[]) =>
  players.map(({ id }) => id)

function screenOf({
  teams,
  queue,
  attendanceVersion,
}: DrawPreviewResponse): OnScreen {
  return {
    teams: teams.map(({ players }) => idsOf(players)),
    queue: idsOf(queue),
    attendanceVersion,
  }
}

const drawOnScreen = async (body: object = {}) => screenOf(await preview(body))

async function saveNewDraw(body: object = {}): Promise<OnScreen> {
  const screen = await drawOnScreen(body)
  expect((await save(screen)).status).toBe(200)
  return screen
}

/** The same teams, in any order of teams and players. */
const divisionOf = (teams: readonly (readonly string[])[]) =>
  teams.map((team) => team.toSorted().join()).toSorted()

function replaceIn(list: readonly string[], one: string, other: string) {
  return list.map((id) => (id === one ? other : id))
}

const swapFirsts = ([one = [], other = []]: OnScreen["teams"]) => [
  [String(other[0]), ...one.slice(1)],
  [String(one[0]), ...other.slice(1)],
]

const lineupOf = ({ teams, queue }: SessionResponse) => ({
  teams: divisionOf(teams.map(({ players }) => idsOf(players))),
  queue: idsOf(queue),
})

const ROUTES = [
  ["POST", "/draw/preview"],
  ["PUT", "/draw"],
  ["POST", "/reopen"],
] as const

describe.each(ROUTES)("access to %s %s (RN-001, RN-002)", (method, path) => {
  const requestOf = async () =>
    path === "/draw/preview"
      ? { mode: "balanced" }
      : path === "/draw"
        ? drawOnScreen()
        : undefined

  it.each([
    [null, 401, "unauthenticated"],
    ["stranger", 404, "not_found"],
    ["pedro", 403, "forbidden"],
    ["mila", 200, undefined],
    ["ana", 200, undefined],
    ["olga", 200, undefined],
  ])("%s receives %i", async (account, status, code) => {
    confirm(6)
    const request = await requestOf()
    const before = structuredClone(store.tables)

    const response = await send(account, method, path, request)

    expect(response.status).toBe(status)
    expect(response.body.code).toBe(code)
    if (status !== 200) {
      expect(apiErrorSchema.parse(response.body)).toEqual(response.body)
      expect(store.tables).toEqual(before)
    }
  })

  it("answers the same 404 to a session of another group, unknown and malformed", async () => {
    confirm(6)
    night.schedule(ANOTHER_SESSION, { groupId: "other" })
    const request = await requestOf()
    const before = structuredClone(store.tables)
    const call = (sessionId: string) =>
      send("ana", method, path, request, { sessionId })

    const ofAnotherGroup = await call(ANOTHER_SESSION)

    expect(ofAnotherGroup.status).toBe(404)
    expect(ofAnotherGroup.body.code).toBe("not_found")
    expect(await call(UNKNOWN_ID)).toEqual(ofAnotherGroup)
    expect(await call("1")).toEqual(ofAnotherGroup)
    expect(store.tables).toEqual(before)
  })

  it("looks at the role before the session", async () => {
    confirm(6)
    const request = await requestOf()

    for (const sessionId of [ANOTHER_SESSION, UNKNOWN_ID, "1"]) {
      const { status } = await send("pedro", method, path, request, {
        sessionId,
      })
      expect(status).toBe(403)
    }
  })

  it.each([
    ["in_progress", "teams_locked"],
    ["closed", "teams_locked"],
    ["voided", "teams_locked"],
    ["canceled", "invalid_transition"],
  ] as const)("is refused in a %s session", async (status, code) => {
    confirm(6)
    const request = await requestOf()
    turnInto(status)
    const before = structuredClone(store.tables)

    const response = await send("olga", method, path, request)

    expect(response).toMatchObject({ status: 409, body: { code } })
    expect(store.tables).toEqual(before)
    if (code === "teams_locked") {
      expect(response.body.message).toBe(
        "A 1ª partida já começou. Os times estão definidos."
      )
    }
  })
})

describe("bodies", () => {
  it.each([
    ["POST", "/draw/preview", undefined],
    ["POST", "/draw/preview", {}],
    ["POST", "/draw/preview", { mode: "fair" }],
    ["POST", "/draw/preview", { mode: "random", teams: [["1"]] }],
    [
      "POST",
      "/draw/preview",
      { mode: "random", teams: [[UNKNOWN_ID], [UNKNOWN_ID]] },
    ],
    ["PUT", "/draw", undefined],
    ["PUT", "/draw", { teams: [], queue: [], attendanceVersion: "a" }],
    ["PUT", "/draw", { teams: [[], []], queue: [] }],
  ])("answers 400 to %s %s with %j", async (method, path, body) => {
    confirm(6)

    expect(await send("ana", method, path, body)).toMatchObject(INVALID)
    expect(store.tables.teams).toEqual([])
  })
})

describe("who is drawn (RN-040, RN-041)", () => {
  it("takes only the confirmed outfield players, and keeps the queue in its order", async () => {
    const waiting = enqueue(2)
    const confirmed = confirm(7)
    confirm(1, { position: "goalkeeper" })
    register()
    answered(register(), "declined")
    answered(register(), "injured")
    confirm(1, { groupId: "other" })

    const { teams, queue } = await drawOnScreen()

    expect(teams.map(({ length }) => length)).toEqual([3, 3])
    expect([...teams.flat(), queue[0]].toSorted()).toEqual(confirmed)
    expect(queue.slice(1)).toEqual(waiting)
  })

  it("takes the goalkeepers without a goalkeeper strategy", async () => {
    turnInto("preparing", { goalkeeperMode: "none" })
    const people = [...confirm(5), ...confirm(1, { position: "goalkeeper" })]

    expect((await drawOnScreen()).teams.flat().toSorted()).toEqual(people)
  })

  it.each([
    [0, 6, "Faltam 6 jogadores."],
    [4, 2, "Faltam 2 jogadores."],
    [5, 1, "Falta 1 jogador."],
  ])(
    "with %i confirmed, tells that %i are missing",
    async (confirmed, missingPlayers, message) => {
      confirm(confirmed)
      confirm(2, { position: "goalkeeper" })
      enqueue(3)

      const { status, body } = await requestPreview()

      expect(status).toBe(409)
      expect(notEnoughPlayersErrorSchema.parse(body)).toEqual(body)
      expect(body).toMatchObject({ message, details: { missingPlayers } })
    }
  )

  it("refuses at once a draw that could not be saved", async () => {
    turnInto("preparing", { maxTeams: 2, leftoverPolicy: "distribute" })
    confirm(80)
    expect((await requestPreview({ mode: "random" })).status).toBe(200)

    confirm(1)

    expect(await requestPreview({ mode: "random" })).toEqual({
      status: 409,
      body: {
        code: "too_many_players",
        message: "Tem gente demais para um sorteio só.",
      },
    })
  })
})

describe("the teams of a draw (RN-042, RN-045, RN-095)", () => {
  it.each(["random", "balanced"])(
    "%s: exact teams, and the rest in the queue",
    async (mode) => {
      confirm(11)

      const { teams, queue } = await drawOnScreen({ mode })

      expect(teams.map(({ length }) => length)).toEqual([3, 3, 3])
      expect(queue).toHaveLength(2)
    }
  )

  it.each(["random", "balanced"])(
    "%s: distributing, teams at most 1 apart and nobody new in the queue",
    async (mode) => {
      turnInto("preparing", { leftoverPolicy: "distribute" })
      const waiting = enqueue(1)
      confirm(8)

      const screen = await drawOnScreen({ mode })

      expect(screen.teams.map(({ length }) => length)).toEqual([4, 4])
      expect(screen.queue).toEqual(waiting)
      expect((await save(screen)).status).toBe(200)
    }
  )

  it("follows the default vests of the venue, and saves the same colors", async () => {
    store.tables.vestSet = [
      { name: "Verde", hex: "#2E9E4F", isDefault: false },
      { name: "Azul", hex: "#2F6FD6", isDefault: true },
    ]
    confirm(9)
    const labelsOf = (
      teams: readonly { name: string; colorName: string; colorHex: string }[]
    ) => teams.map((team) => [team.name, team.colorName, team.colorHex])

    const drawn = await preview()
    const { body } = await save(screenOf(drawn))

    expect(labelsOf(drawn.teams)).toEqual([
      ["Time Azul", "Azul", "#2F6FD6"],
      ["Time Verde", "Verde", "#2E9E4F"],
      ["Time Amarelo", "Amarelo", "#F2C200"],
    ])
    expect(labelsOf(body.teams)).toEqual(labelsOf(drawn.teams))
    expect(
      body.teams.map(({ position }: { position: number }) => position)
    ).toEqual([1, 2, 3])
  })
})

describe("drawing again (RN-219)", () => {
  it("avoids the teams on the screen, even moved by hand", async () => {
    // Four alike players in pairs have only three divisions, all as balanced.
    turnInto("preparing", { fieldPlayersPerTeam: 2, maxTeams: 2 })
    confirm(4)
    const drawn = await drawOnScreen()
    const moved = swapFirsts(drawn.teams)
    expect(divisionOf(moved)).not.toEqual(divisionOf(drawn.teams))

    for (let attempt = 0; attempt < 12; attempt++) {
      const again = await preview({ teams: moved })
      expect(divisionOf(screenOf(again).teams)).not.toEqual(divisionOf(moved))
      expect(again.repeated).toBe(false)
    }
  })

  it("tells when no other division is possible", async () => {
    turnInto("preparing", { fieldPlayersPerTeam: 1, maxTeams: 2 })
    confirm(2)
    const { teams } = await drawOnScreen()

    const again = await preview({ teams })

    expect(again.repeated).toBe(true)
    expect(divisionOf(screenOf(again).teams)).toEqual(divisionOf(teams))
  })

  it("draws the queue too after saving, each time", async () => {
    confirm(7)
    const { teams, queue } = await saveNewDraw()
    const queued = new Set(queue)

    for (let attempt = 0; attempt < 10; attempt++) {
      const again = await drawOnScreen({ teams })
      expect(again.queue).toHaveLength(1)
      queued.add(String(again.queue[0]))
    }

    expect(queued.size).toBeGreaterThan(1)
  })

  it("replaces the saved teams until the first match", async () => {
    const people = confirm(7)
    const first = await saveNewDraw()
    const { teams: firstTeams } = await readSession()

    const second = await saveNewDraw({ teams: first.teams })

    const session = await readSession()
    expect([...second.teams.flat(), ...second.queue].toSorted()).toEqual(people)
    expect(lineupOf(session)).toEqual({
      teams: divisionOf(second.teams),
      queue: second.queue,
    })
    expect(store.tables.teams).toHaveLength(2)
    expect(store.tables.members).toHaveLength(6)
    expect(idsOf(firstTeams)).not.toEqual(idsOf(session.teams))
  })
})

describe("moving by hand (RN-046, RN-220)", () => {
  it("summarizes the teams as they came, without drawing", async () => {
    const strong = confirm(3, { elo: 1500, skill: "high", pace: "fast" })
    const weak = confirm(3, { elo: 1200, skill: "low", pace: "slow" })
    const [last] = weak
    const teams = [strong, weak.slice(1)]

    const { attendanceVersion } = await drawOnScreen()

    const moved = await preview(
      { keepTeams: true, teams, queue: [last], attendanceVersion },
      "ana"
    )

    expect(screenOf(moved)).toMatchObject({ teams, queue: [last] })
    expect(moved.repeated).toBe(false)
    expect(moved.teams.map(({ summary }) => summary)).toEqual([
      {
        averageElo: 1500,
        goalsPerMatch: 0,
        attributes: {
          positions: { defense: 0, midfield: 3, attack: 0 },
          skill: 9,
          pace: 9,
        },
      },
      {
        averageElo: 1200,
        goalsPerMatch: 0,
        attributes: {
          positions: { defense: 0, midfield: 2, attack: 0 },
          skill: 2,
          pace: 2,
        },
      },
    ])
  })

  it("accepts an empty team on the screen", async () => {
    const people = confirm(6)

    const { attendanceVersion } = await drawOnScreen()

    const { teams } = await preview({
      keepTeams: true,
      teams: [people, []],
      attendanceVersion,
    })

    expect(teams[1]).toMatchObject({
      players: [],
      summary: { averageElo: 0, goalsPerMatch: 0 },
    })
  })

  it("saves a change between a team and the queue, before and after saving", async () => {
    confirm(7)
    const swapFirst = ({ teams, queue, attendanceVersion }: OnScreen) => {
      const [inTeam, inQueue] = [String(teams[0]?.[0]), String(queue[0])]
      return {
        teams: teams.map((team) => replaceIn(team, inTeam, inQueue)),
        queue: [inTeam],
        attendanceVersion,
      }
    }
    const moved = swapFirst(await drawOnScreen())
    expect((await save(moved)).status).toBe(200)
    expect(lineupOf(await readSession())).toEqual({
      teams: divisionOf(moved.teams),
      queue: moved.queue,
    })

    const { teams, queue } = moved
    const reopened = await drawOnScreen({ keepTeams: true, teams, queue })
    const movedAgain = swapFirst(reopened)

    expect((await save(movedAgain)).status).toBe(200)
    expect(lineupOf(await readSession())).toEqual({
      teams: divisionOf(movedAgain.teams),
      queue: movedAgain.queue,
    })
  })

  it("keeps the saved teams even when who arrived would fill one more", async () => {
    confirm(6)
    const { teams } = await saveNewDraw()
    const late = [register(), register(), register()]
    for (const id of late) await mark(id, "confirmed")

    const kept = await drawOnScreen({ keepTeams: true, teams, queue: late })
    const drawnAgain = await drawOnScreen({ teams })

    expect(drawnAgain.teams).toHaveLength(3)
    expect((await save(kept)).status).toBe(200)
    expect(lineupOf(await readSession())).toEqual({
      teams: divisionOf(teams),
      queue: late,
    })
  })

  /** The saved teams as anyone opens them, one player short. */
  async function openAfterGivingUp(): Promise<OnScreen> {
    const { teams } = await saveNewDraw()
    await mark(String(teams[0]?.[0]), "declined")
    const { teams: left, queue } = await readSession()
    return drawOnScreen({
      keepTeams: true,
      teams: left.map(({ players }) => idsOf(players)),
      queue: idsOf(queue),
    })
  }

  it.each(["rotate_loser", "distribute"] as const)(
    "swaps two players with a spot left and too few people to draw (%s)",
    async (leftoverPolicy) => {
      turnInto("preparing", { leftoverPolicy })
      confirm(6)
      const screen = await openAfterGivingUp()
      expect(screen.teams.map(({ length }) => length)).toEqual([2, 3])
      const teams = swapFirsts(screen.teams)

      expect((await save({ ...screen, teams })).status).toBe(200)
      expect(lineupOf(await readSession())).toEqual({
        teams: divisionOf(teams),
        queue: [],
      })
    }
  )

  it("moves the spot to the other team", async () => {
    confirm(6)
    const screen = await openAfterGivingUp()
    const [short = [], full = []] = screen.teams
    const teams = [[...short, String(full[0])], full.slice(1)]

    expect((await save({ ...screen, teams })).status).toBe(200)
  })

  it("keeps the spot or fills it with who is in the queue", async () => {
    confirm(7)
    const screen = await openAfterGivingUp()
    const [short = [], full = []] = screen.teams

    expect((await save(screen)).status).toBe(200)
    const { teams, queue } = screen
    const reopened = await drawOnScreen({ keepTeams: true, teams, queue })
    const filled = { teams: [[...short, ...screen.queue], full], queue: [] }
    expect((await save({ ...reopened, ...filled })).status).toBe(200)
  })

  it("opens no spot that was not there", async () => {
    confirm(7)
    const { teams } = await saveNewDraw()
    const { queue, ...screen } = await drawOnScreen({
      keepTeams: true,
      teams,
      queue: idsOf((await readSession()).queue),
    })
    const [one = [], other = []] = teams

    expect(
      await save({
        ...screen,
        teams: [one.slice(1), other],
        queue: [...queue, String(one[0])],
      })
    ).toMatchObject(INVALID)
  })

  it("opens no other spot in teams one player short", async () => {
    confirm(7)
    const screen = await openAfterGivingUp()
    const [short = [], full = []] = screen.teams

    expect(
      await save({
        ...screen,
        teams: [short, full.slice(1)],
        queue: [...screen.queue, String(full[0])],
      })
    ).toMatchObject(INVALID)
  })

  it.each([
    ["repeated", (ids: string[]) => [[...ids, String(ids[0])], []]],
    ["unknown", (ids: string[]) => [[...ids.slice(1), UNKNOWN_ID], []]],
  ])("answers 400 to a player %s", async (_kind, change) => {
    const teams = change(confirm(6))

    expect(await requestPreview({ keepTeams: true, teams })).toMatchObject(
      INVALID
    )
  })

  it("answers 400 to a player of another group, without telling who it is", async () => {
    const people = confirm(6)
    const alien = register({ groupId: "other", name: "Alien" })

    const response = await requestPreview({
      keepTeams: true,
      teams: [people, [alien]],
    })

    expect(response).toMatchObject(INVALID)
    expect(JSON.stringify(response.body)).not.toContain("Alien")
  })

  it("gives no new version to teams older than the attendance", async () => {
    confirm(6)
    const { teams } = await saveNewDraw()
    const late = register()
    await mark(late, "confirmed")

    expect(await requestPreview({ keepTeams: true, teams })).toEqual(CHANGED)

    await mark(late, "declined")
    expect((await requestPreview({ keepTeams: true, teams })).status).toBe(200)
    await mark(String(teams[0]?.[0]), "declined")
    expect(await requestPreview({ keepTeams: true, teams })).toEqual(CHANGED)
  })
})

describe("saveRefusal says what saving answers", () => {
  /** The reason of the preview, after checking it against the answer of saving. */
  async function saveRefusalOf(body: object) {
    const { saveRefusal, ...previewed } = await preview(body)
    const { status } = await save(screenOf({ saveRefusal, ...previewed }))
    expect(saveRefusal === null).toBe(status === 200)
    return saveRefusal
  }

  const open = async () => {
    const { teams, queue } = await readSession()
    return drawOnScreen({
      keepTeams: true,
      teams: teams.map(({ players }) => idsOf(players)),
      queue: idsOf(queue),
    })
  }

  it.each([
    ["rotate_loser", { code: "team_size", playersPerTeam: 3 }],
    ["distribute", { code: "distributed_team_size", minPlayersPerTeam: 3 }],
  ] as const)(
    "of a draw and of what is moved by hand (%s)",
    async (leftoverPolicy, wrongSize) => {
      turnInto("preparing", { leftoverPolicy })
      const [late = ""] = enqueue(1)
      confirm(6)
      expect(await saveRefusalOf({})).toBeNull()

      const opened = await open()
      const [one = [], other = []] = opened.teams
      const first = String(one[0])
      const keep = { ...opened, keepTeams: true }

      expect(
        await saveRefusalOf({
          ...keep,
          teams: [one.slice(1), other],
          queue: [...opened.queue, first],
        })
      ).toEqual(wrongSize)
      expect(
        await saveRefusalOf({ ...keep, teams: [one.concat(other), []] })
      ).toEqual(wrongSize)
      expect(opened.queue).toEqual([late])
      expect(
        await saveRefusalOf({
          ...keep,
          teams: [replaceIn(one, first, late), other],
          queue: [first],
        })
      ).toBeNull()
      await mark(String(other[0]), "declined")
      expect(
        await saveRefusalOf({ ...(await open()), keepTeams: true })
      ).toBeNull()
    }
  )

  it("of a queue that grew, when distributing", async () => {
    turnInto("preparing", { leftoverPolicy: "distribute" })
    confirm(7)
    const { teams, ...screen } = await drawOnScreen()
    const left = String(teams.find(({ length }) => length === 4)?.[0])

    expect(
      await saveRefusalOf({
        ...screen,
        keepTeams: true,
        teams: teams.map((team) => team.filter((id) => id !== left)),
        queue: [left],
      })
    ).toEqual({ code: "queue_grew", maxQueued: 0 })
  })

  it("of saved teams with a spot that nobody can fill (RN-046)", async () => {
    confirm(6)
    const { teams } = await saveNewDraw()
    await mark(String(teams[0]?.[0]), "declined")
    const screen = await open()
    const [short = [], full = []] = screen.teams

    expect(
      await saveRefusalOf({
        ...screen,
        keepTeams: true,
        teams: [short.slice(1), [...full, String(short[0])]],
      })
    ).toEqual({ code: "saved_team_sizes", sizes: [2, 3] })
  })

  it("of a goalkeeper in a team", async () => {
    confirm(6)
    const [keeper = ""] = enqueue(1, { position: "goalkeeper" })
    const {
      teams: [one = [], other = []],
      ...screen
    } = await drawOnScreen()
    const first = String(one[0])

    expect(
      await saveRefusalOf({
        ...screen,
        keepTeams: true,
        teams: [replaceIn(one, first, keeper), other],
        queue: [first],
      })
    ).toEqual({ code: "goalkeeper_in_team" })
  })

  it("of fewer than two teams", async () => {
    const versionOf = async () => (await drawOnScreen()).attendanceVersion
    const people = confirm(6)
    const attendanceVersion = await versionOf()

    for (const teams of [[], [people]]) {
      const queue = teams.length === 0 ? people : []
      expect(
        await saveRefusalOf({
          keepTeams: true,
          teams,
          queue,
          attendanceVersion,
        })
      ).toEqual({ code: "invalid_teams" })
    }
  })
})

describe("a draw older than the game", () => {
  const CAUSES: [string, (screen: OnScreen) => Promise<unknown>][] = [
    [
      "the attendance changed",
      ({ teams }) => mark(String(teams[0]?.[0]), "declined"),
    ],
    [
      "somebody else saved other teams",
      (screen) => save({ ...screen, teams: swapFirsts(screen.teams) }, "ana"),
    ],
    [
      "somebody else saved the same people in the same teams",
      (screen) => save(screen, "ana"),
    ],
  ]

  it.each(CAUSES)(
    "is refused with the same words, moving and saving, when %s",
    async (_name, change) => {
      confirm(7)
      await saveNewDraw()
      const screen = await drawOnScreen()
      expect(await change(screen)).toMatchObject({ status: 200 })

      expect(await requestPreview({ keepTeams: true, ...screen })).toEqual(
        CHANGED
      )
      expect(await save(screen)).toEqual(CHANGED)
    }
  )
})

describe("moving after another operator saved", () => {
  it("is refused with the version of the screen, and the saved teams stay", async () => {
    confirm(6)
    await saveNewDraw()
    const { teams, attendanceVersion } = await drawOnScreen()
    expect((await save(await drawOnScreen(), "ana")).status).toBe(200)
    const saved = await readSession()
    const moved = swapFirsts(teams)

    expect(
      await requestPreview({ keepTeams: true, teams: moved, attendanceVersion })
    ).toEqual(CHANGED)
    expect(await readSession()).toEqual(saved)
  })

  it("is refused without a version to teams that are no longer the saved ones", async () => {
    confirm(6)
    const { teams: mine, queue } = await saveNewDraw()
    const screen = await drawOnScreen()
    const theirs = { ...screen, teams: swapFirsts(mine) }
    expect((await save(theirs, "ana")).status).toBe(200)

    expect(
      await requestPreview({ keepTeams: true, teams: mine, queue })
    ).toEqual(CHANGED)
  })

  it("is refused without a version to a queue in another order", async () => {
    confirm(8)
    const { teams, queue } = await saveNewDraw()
    const open = (ids: readonly string[]) =>
      requestPreview({ keepTeams: true, teams, queue: ids })

    expect((await open(queue)).status).toBe(200)
    expect(await open(queue.toReversed())).toEqual(CHANGED)
  })

  it("is refused without a version before any draw is saved", async () => {
    confirm(6)
    const { teams } = await drawOnScreen()

    expect(await requestPreview({ keepTeams: true, teams })).toEqual(CHANGED)
  })

  it("goes on with the current version, or without one, as who opens the saved teams", async () => {
    confirm(6)
    const { teams } = await saveNewDraw()

    const opened = await drawOnScreen({ keepTeams: true, teams })
    const moved = await drawOnScreen({ keepTeams: true, ...opened })

    expect(moved).toEqual(opened)
    expect((await save(moved)).status).toBe(200)
  })

  it("does not mind an old version when drawing again", async () => {
    confirm(6)
    const { teams, attendanceVersion } = await saveNewDraw()

    expect((await requestPreview({ teams, attendanceVersion })).status).toBe(
      200
    )
  })
})

describe("the limits of the preview, per account", () => {
  const draw = (account?: string) => requestPreview({}, account)
  const LIMITED = { status: 429, body: { code: "rate_limited" } }

  async function useUp(limit: number, request: () => ReturnType<typeof draw>) {
    for (let sent = 0; sent < limit; sent += 1) {
      expect((await request()).status).toBe(200)
    }
  }

  it("limits the draws of an account, and lets it and the others work", async () => {
    confirm(6)
    const screen = await drawOnScreen()
    await useUp(DRAW_LIMIT - 1, draw)

    const refused = await draw()

    expect(refused).toMatchObject(LIMITED)
    expect(apiErrorSchema.parse(refused.body)).toEqual(refused.body)
    expect((await requestPreview({ keepTeams: true, ...screen })).status).toBe(
      200
    )
    expect((await draw("ana")).status).toBe(200)
  })

  it("limits the moves apart from the draws", async () => {
    confirm(6)
    const screen = await drawOnScreen()
    const move = () => requestPreview({ keepTeams: true, ...screen })
    await useUp(MOVE_LIMIT, move)

    expect(await move()).toMatchObject(LIMITED)
    expect((await draw()).status).toBe(200)
  })

  it("counts as a draw what does not ask for the teams as they came", async () => {
    confirm(6)
    await useUp(DRAW_LIMIT, draw)

    for (const keepTeams of ["true", 1, null, false]) {
      expect(await requestPreview({ keepTeams })).toMatchObject(LIMITED)
    }
  })

  it("adds up the sessions of every group", async () => {
    night.schedule(ANOTHER_SESSION)
    confirm(6)
    await useUp(DRAW_LIMIT, draw)

    expect(
      await send(
        "mila",
        "POST",
        "/draw/preview",
        { mode: "balanced" },
        { sessionId: ANOTHER_SESSION }
      )
    ).toMatchObject(LIMITED)
  })

  it("looks at the role first, however many the requests", async () => {
    for (let sent = 0; sent <= DRAW_LIMIT; sent += 1) {
      expect((await draw("pedro")).status).toBe(403)
      expect((await draw("stranger")).status).toBe(404)
    }
  })
})

describe("PUT draw (UC-08)", () => {
  it("saves the teams and the queue, and shows them to every member", async () => {
    const waiting = enqueue(2)
    confirm(7)
    const screen = await drawOnScreen()

    const { status, body } = await save(screen)

    expect(status).toBe(200)
    expect(sessionSchema.parse(body)).toEqual(body)
    expect(body.status).toBe("drawn")
    expect(await readSession()).toEqual(body)
    expect(lineupOf(body)).toEqual({
      teams: divisionOf(screen.teams),
      queue: screen.queue,
    })
    expect(screen.queue.slice(1)).toEqual(waiting)
    const { body: list } = await send("pedro", "GET", "/attendance")
    const queued = attendanceResponseSchema
      .parse(list)
      .players.filter((player) => player.status === "queued")
      .toSorted((a, b) => (a.queuePosition ?? 0) - (b.queuePosition ?? 0))
    expect(idsOf(queued)).toEqual(screen.queue)
    expect(queued.map(({ queuePosition }) => queuePosition)).toEqual([1, 2, 3])
  })

  const LINEUPS: [string, (screen: OnScreen, outsider: string) => object][] = [
    [
      "a repeated player",
      ({ teams, queue }) => ({
        teams: teams.map((team) =>
          replaceIn(team, String(teams[0]?.[0]), String(teams[1]?.[0]))
        ),
        queue,
      }),
    ],
    [
      "a player from outside the attendance",
      ({ teams }, outsider) => ({ teams, queue: [outsider] }),
    ],
    ["somebody missing", () => ({ queue: [] })],
    ["a player of nobody", ({ teams }) => ({ teams, queue: [UNKNOWN_ID] })],
    [
      "a team too large and another too small",
      ({ teams: [one = [], other = []] }) => ({
        teams: [[...one, String(other[0])], other.slice(1)],
      }),
    ],
    [
      "one team more",
      ({ teams, queue }) => ({ teams: [...teams, queue], queue: [] }),
    ],
  ]

  it.each(LINEUPS)("refuses %s", async (_name, change) => {
    confirm(7)
    const outsider = register()
    const screen = await drawOnScreen()
    const before = structuredClone(store.tables)

    const response = await save({ ...screen, ...change(screen, outsider) })

    expect(response).toMatchObject(INVALID)
    expect(store.tables).toEqual(before)
  })

  it("refuses a player of another group, without telling who it is", async () => {
    confirm(7)
    const alien = register({ groupId: "other", name: "Alien" })
    const screen = await drawOnScreen()

    const response = await save({ ...screen, queue: [alien] })

    expect(response).toMatchObject(INVALID)
    expect(JSON.stringify(response.body)).not.toContain("Alien")
    expect(store.tables.members).toEqual([])
  })

  it("trades a player of a team for who arrived late, when distributing (UC-08 A1)", async () => {
    turnInto("preparing", { leftoverPolicy: "distribute" })
    confirm(7)
    const [late] = enqueue(1)
    const { teams, ...screen } = await drawOnScreen()
    const left = String(teams[0]?.[0])
    const traded = {
      ...screen,
      teams: teams.map((team) => replaceIn(team, left, String(late))),
      queue: [left],
    }

    expect((await save(traded)).status).toBe(200)
    expect(lineupOf(await readSession())).toEqual({
      teams: divisionOf(traded.teams),
      queue: [left],
    })
  })

  it("refuses to leave in the queue who should be in a team, when distributing", async () => {
    turnInto("preparing", { leftoverPolicy: "distribute" })
    confirm(7)
    const { teams, ...screen } = await drawOnScreen()
    const larger = teams.findIndex(({ length }) => length === 4)
    const left = String(teams[larger]?.[0])

    expect(
      await save({
        ...screen,
        teams: teams.map((team) => team.filter((id) => id !== left)),
        queue: [left],
      })
    ).toMatchObject(INVALID)
  })

  it.each([
    [
      "somebody new confirmed",
      (_team: string, other: string) => mark(other, "confirmed"),
    ],
    ["somebody of a team gave up", (team: string) => mark(team, "declined")],
    [
      "somebody of a team went to the queue",
      (team: string) => mark(team, "queued"),
    ],
  ])("is refused when %s after the draw", async (_name, change) => {
    confirm(7)
    const outsider = register()
    const screen = await drawOnScreen()
    await change(String(screen.teams[0]?.[0]), outsider)
    const before = structuredClone(store.tables)

    expect(await save(screen)).toEqual(CHANGED)
    expect(store.tables).toEqual(before)
  })

  it("does not bring back to a team who left it after the preview", async () => {
    confirm(6)
    await saveNewDraw()
    const old = await drawOnScreen()
    const gaveUp = String(old.teams[0]?.[0])
    await mark(gaveUp, "declined")

    expect(await save(old)).toEqual(CHANGED)
    const { teams } = await readSession()
    expect(teams.flatMap(({ players }) => idsOf(players))).not.toContain(gaveUp)
  })

  it("does not mind a goalkeeper who answers in the meantime", async () => {
    confirm(6)
    const screen = await drawOnScreen()
    await mark(register({ position: "goalkeeper" }), "confirmed")

    expect((await save(screen)).status).toBe(200)
  })

  it.each([
    ["with nobody in the queue", "rotate_loser", 6],
    ["distributing", "distribute", 7],
  ] as const)(
    "does not erase the teams that another operator saved, %s",
    async (_name, leftoverPolicy, amount) => {
      turnInto("preparing", { leftoverPolicy })
      confirm(amount)
      await saveNewDraw()
      const mine = await drawOnScreen()
      const theirs = await drawOnScreen()
      expect((await save(theirs, "ana")).status).toBe(200)
      const saved = await readSession()

      expect(await save(mine)).toEqual(CHANGED)
      expect(await readSession()).toEqual(saved)
    }
  )

  it.each([6, 7])(
    "of two at the same time, with %i players, keeps one whole",
    async (amount) => {
      confirm(amount)
      const screens = [await drawOnScreen(), await drawOnScreen()]

      const responses = await Promise.all(screens.map((screen) => save(screen)))

      const winner = responses.findIndex(({ status }) => status === 200)
      expect(responses[1 - winner]).toEqual(CHANGED)
      expect(lineupOf(await readSession())).toEqual({
        teams: divisionOf(screens[winner]?.teams ?? []),
        queue: screens[winner]?.queue,
      })
    }
  )

  it("changes nothing when the database fails halfway", async () => {
    confirm(7)
    await saveNewDraw()
    const screen = await drawOnScreen()
    const before = structuredClone(store.tables)
    store.failOn = "saveDraw"

    expect((await save(screen)).status).toBe(500)
    expect(store.tables).toEqual(before)
  })
})

describe("what each role receives (RN-216, RN-220)", () => {
  const ATTRIBUTES =
    /attribute|skill|pace|fieldPosition|field_position|positions|defense|midfield|attack|"(low|medium|high|slow|fast)"/i

  it("a moderator receives only the ELO and the goals, drawing and moving", async () => {
    confirm(7, { userId: "someone" })

    const drawn = await requestPreview({}, "mila")
    const moved = await requestPreview(
      { keepTeams: true, ...screenOf(drawn.body) },
      "mila"
    )

    for (const { status, body } of [drawn, moved]) {
      expect(status).toBe(200)
      expect(JSON.stringify(body)).not.toMatch(ATTRIBUTES)
      expect(JSON.stringify(body)).not.toContain("someone")
      for (const { summary } of body.teams) {
        expect(Object.keys(summary)).toEqual(["averageElo", "goalsPerMatch"])
      }
    }
  })

  it.each(["ana", "olga"])(
    "%s receives the sums of each team, and not the attributes of each player",
    async (account) => {
      confirm(7, { userId: "someone" })

      const { teams, queue } = await preview({}, account)

      for (const { summary } of teams) {
        expect(summary.attributes).toEqual({
          positions: { defense: 0, midfield: 3, attack: 0 },
          skill: 6,
          pace: 6,
        })
      }
      const people = JSON.stringify([
        queue,
        teams.map(({ players }) => players),
      ])
      expect(people).not.toMatch(ATTRIBUTES)
      expect(people).not.toContain("someone")
    }
  )

  it.each(["pedro", "mila", "ana", "olga"])(
    "%s sees the saved teams without any attribute",
    async (account) => {
      confirm(7, { userId: "someone" })
      const saved = await save(await drawOnScreen(), "ana")
      const text = JSON.stringify([
        saved.body,
        await readSession(account),
        (await send(account, "GET", "/attendance")).body,
      ])

      expect(text).not.toMatch(ATTRIBUTES)
      expect(text).not.toContain("someone")
    }
  )

  it("tells the reader who they are", async () => {
    confirm(5)
    const [mine] = confirm(1, { userId: "pedro", avatarKey: "p.webp" })
    await saveNewDraw()

    const players = (await readSession("pedro")).teams.flatMap(
      (team) => team.players
    )

    expect(players.filter(({ isMe }) => isMe)).toMatchObject([
      { id: mine, avatarUrl: "https://api.test/uploads/p.webp" },
    ])
  })
})

describe("the saved draw", () => {
  it("does not change when a player is rated again (UC-39 A2)", async () => {
    confirm(9)
    await saveNewDraw()
    const before = await readSession()

    store.tables.players = store.tables.players.map((player, index) => ({
      ...player,
      skill: index % 2 ? "low" : "high",
      pace: "slow",
      fieldPosition: "attack",
    }))

    expect(await readSession()).toEqual(before)
  })

  it("shows nobody in a team they left", async () => {
    confirm(6)
    const { teams } = await saveNewDraw()
    const gaveUp = String(teams[0]?.[0])
    await mark(gaveUp, "declined")

    const session = await readSession()

    expect(JSON.stringify(session)).not.toContain(gaveUp)
    expect(session.teams.map(({ players }) => players.length)).toEqual([2, 3])
  })

  it("counts who is missing to draw again, with who is in the queue", async () => {
    confirm(7)
    const { teams } = await saveNewDraw()
    const missing = async () =>
      (await send("pedro", "GET", "/attendance")).body.counter.missingForDraw
    const [one, other] = teams.flat()

    await mark(String(one), "declined")
    expect(await missing()).toBe(0)
    expect((await requestPreview()).status).toBe(200)

    await mark(String(other), "declined")
    expect(await missing()).toBe(1)
    expect((await requestPreview()).body.details).toEqual({ missingPlayers: 1 })
  })

  it("sets the counter of the attendance, whoever arrives or leaves", async () => {
    confirm(7)
    const { teams } = await saveNewDraw()
    await mark(String(teams[0]?.[0]), "declined")

    const { body } = await send("pedro", "GET", "/attendance")

    expect(body.counter).toMatchObject({
      outfieldConfirmed: 5,
      teamCount: 2,
      missingForNextTeam: null,
    })
  })
})

describe("POST reopen (UC-09)", () => {
  it("discards the teams and confirms again who is in the queue", async () => {
    const people = [...enqueue(1), ...confirm(7)]
    await saveNewDraw()

    const { status, body } = await reopen()

    expect(status).toBe(200)
    expect(sessionSchema.parse(body)).toEqual(body)
    expect(body).toMatchObject({ status: "preparing", teams: [], queue: [] })
    expect(store.tables.members).toEqual([])
    expect(store.tables.answers.map(({ status }) => status)).toEqual(
      people.map(() => "confirmed")
    )
    expect((await drawOnScreen()).teams).toHaveLength(2)
  })

  it("does not bring back who gave up", async () => {
    confirm(6)
    const { teams } = await saveNewDraw()
    const gaveUp = String(teams[0]?.[0])
    await mark(gaveUp, "declined")

    await reopen()

    expect(
      store.tables.answers.find(({ playerId }) => playerId === gaveUp)?.status
    ).toBe("declined")
  })

  it("repeated, does not touch the queue of a session in preparation", async () => {
    const [first, second] = enqueue(2)

    expect((await reopen()).status).toBe(200)
    expect(idsOf((await readSession()).queue)).toEqual([first, second])
  })
})
