import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ACCOUNT_GAMES, type AccountGames } from "../../kernel/account-games.js"
import { OPEN_GAMES, type OpenGames } from "../../kernel/open-games.js"
import { PLAYER_GAMES, type PlayerGames } from "../../kernel/player-games.js"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
  idOf,
} from "../../testing/sessions-night.js"

const GOAL = idOf(901)
const PAUSE = idOf(902)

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

const goTo = (second: number) =>
  vi.setSystemTime(NOON.getTime() + second * 1000)

/** What was told since the last time. */
function told() {
  const { published } = store
  store.published = []
  return published
}

/** The open games are read after the commit, and nobody waits for it. */
const gamesRead = () => new Promise((resolve) => setImmediate(resolve))

const here = (changes: string[], extra: object = {}) => ({
  groupId: "racha",
  sessionId: TONIGHT,
  changes,
  ...extra,
})
const inAnother = (changes: string[]) => ({
  ...here(changes),
  sessionId: ANOTHER_SESSION,
})

async function send(
  method: string,
  path: string,
  body?: object,
  { account = "ana", expected = 200 } = {}
) {
  const response = await night.send(account, method, path, body)
  expect(response.status).toBe(expected)
  return response.body
}

describe("the attendance", () => {
  const answerMine = (answer: string, expected = 200) =>
    send("PUT", "/attendance/me", { answer }, { account: "pedro", expected })
  const answerOf = (playerId: string, status: string) =>
    send("PUT", `/attendance/${playerId}`, { status })

  it("tells the answer of the player, once", async () => {
    night.register("Pedro", { userId: "pedro" })

    await answerMine("going")
    expect(told()).toEqual([here(["attendance"])])

    await answerMine("going")
    expect(told()).toEqual([])
  })

  it("tells the answer that the operator gives, and the team that it opens", async () => {
    const { teamIds } = night.drawTeams()
    const player = store.tables.members.find(
      ({ teamId }) => teamId === teamIds[0]
    )

    await answerOf(String(player?.playerId), "declined")

    expect(told()).toEqual([here(["attendance", "teams"])])
  })

  it("tells every open game that an injury reaches, even without an answer there", async () => {
    night.schedule(ANOTHER_SESSION, { status: "in_progress" })
    night.schedule(idOf(3), { status: "closed" })
    night.schedule(idOf(4), { groupId: "other" })
    const everyGame = [
      here(["attendance"]),
      inAnother(["attendance", "teams", "match"]),
    ]
    const pedro = night.register("Pedro", { userId: "pedro" })
    night.answered(pedro, "confirmed")

    await answerMine("injured")
    expect(told()).toEqual(everyGame)

    await answerMine("injured")
    expect(told()).toEqual([])

    await answerMine("recovered")
    expect(told()).toEqual(everyGame)
  })

  it("tells nothing when the change is undone or refused", async () => {
    night.register("Pedro", { userId: "pedro" })
    store.failOn = "openInjury"
    await answerMine("injured", 500)

    night.turnInto("in_progress")
    await answerMine("going", 409)

    expect(told()).toEqual([])
  })

  it("tells who left the queue for a team, unless it fails", async () => {
    const { teamIds, queued } = night.drawTeams()
    store.tables.members.shift()
    const promotion = { playerId: queued, teamId: teamIds[0] }

    store.failOn = "joinTeam"
    await send("POST", "/queue/promote", promotion, { expected: 500 })
    expect(told()).toEqual([])

    store.failOn = null
    await send("POST", "/queue/promote", promotion)
    expect(told()).toEqual([here(["attendance", "teams"])])
  })
})

describe("what comes from other modules", () => {
  const changeStatus = (playerId: string, status: "active" | "inactive") =>
    night.app
      .get<PlayerGames>(PLAYER_GAMES, { strict: false })
      .statusChanged({ groupId: "racha", playerId, status, changedBy: "ana" })

  /** Whoever writes the player tells it, together with what changed in the player. */
  it("answers whether the new status reached a game, and leaves the telling to who asked", async () => {
    night.schedule(ANOTHER_SESSION, { status: "drawn" })
    const guga = night.register("Guga")

    await expect(changeStatus(guga, "inactive")).resolves.toBe(true)
    await expect(changeStatus(guga, "active")).resolves.toBe(false)
    expect(told()).toEqual([])
  })

  const moveToGoal = (playerId: string) =>
    night.app
      .get<PlayerGames>(PLAYER_GAMES, { strict: false })
      .moveToGoal({ groupId: "racha", playerId, changedBy: "ana" })

  it("answers whether a queue lost a new goalkeeper, and leaves the telling to who asked", async () => {
    night.turnInto("drawn")
    const guga = night.register("Guga")
    night.answered(guga, "queued", { queuePosition: 1 })

    await expect(moveToGoal(guga)).resolves.toBe(true)
    await expect(moveToGoal(guga)).resolves.toBe(false)
    expect(told()).toEqual([])
  })

  it("tells the open games of the group, only when the transaction around it ends", async () => {
    night.schedule(ANOTHER_SESSION, { status: "in_progress" })
    night.schedule(idOf(3), { status: "closed" })
    night.schedule(idOf(4), { groupId: "other" })
    const games = night.app.get<OpenGames>(OPEN_GAMES, { strict: false })

    await store.run(async () => {
      games.playersChanged("racha")
      await gamesRead()
      expect(told()).toEqual([])
    })
    await gamesRead()
    expect(told()).toEqual([
      here(["attendance"]),
      inAnother(["attendance", "teams", "match"]),
    ])

    await store
      .run(async () => {
        games.playersChanged("racha")
        throw new Error("refused")
      })
      .catch(() => {})
    await gamesRead()
    expect(told()).toEqual([])
  })

  it("tells the open games of each group of a deleted account", async () => {
    night.turnInto("drawn")
    night.schedule(ANOTHER_SESSION, { groupId: "other" })
    night.schedule(idOf(3), { status: "in_progress" })
    night.register("Pedro", { userId: "pedro" })
    night.register("Pedro", { userId: "pedro", groupId: "other" })
    const games = night.app.get<AccountGames>(ACCOUNT_GAMES, { strict: false })

    await store.run(async () => {
      await games.cancelAttendance("pedro")
      expect(told()).toEqual([])
    })

    expect(told()).toEqual([
      here(["attendance", "teams"]),
      { ...inAnother(["attendance"]), groupId: "other" },
      { ...here(["attendance", "teams", "match"]), sessionId: idOf(3) },
    ])
  })
})

describe("the teams", () => {
  /** The setup refuses two teams of the same color. */
  function drawInColors(teamCount = 3) {
    const drawn = night.drawTeams({}, teamCount)
    store.tables.teams = store.tables.teams.map((team, index) => ({
      ...team,
      colorHex: `#00000${String(index)}`,
    }))
    return drawn
  }

  const everything = here(["session", "attendance", "teams"])

  async function draw() {
    for (let count = 0; count < 6; count++) {
      night.answered(night.register(`Player ${String(count)}`), "confirmed")
    }
    const { teams, queue, attendanceVersion } = await send(
      "POST",
      "/draw/preview",
      { keepTeams: false, mode: "balanced", teams: [], queue: [] }
    )
    const idsOf = (players: { id: string }[]) => players.map(({ id }) => id)
    return {
      teams: teams.map((team: { players: { id: string }[] }) =>
        idsOf(team.players)
      ),
      queue: idsOf(queue),
      attendanceVersion,
    }
  }

  it("tells the saved draw, and not the preview", async () => {
    const lineup = await draw()
    expect(told()).toEqual([])

    await send("PUT", "/draw", lineup)
    expect(told()).toEqual([everything])
  })

  it("tells nothing when saving the draw fails", async () => {
    const lineup = await draw()
    store.failOn = "saveDraw"

    await send("PUT", "/draw", lineup, { expected: 500 })

    expect(told()).toEqual([])
  })

  it("tells that the attendance was opened again, once, unless it fails", async () => {
    night.drawTeams()

    store.failOn = "discardDraw"
    await send("POST", "/reopen", undefined, { expected: 500 })
    expect(told()).toEqual([])

    store.failOn = null
    await send("POST", "/reopen")
    expect(told()).toEqual([everything])

    await send("POST", "/reopen")
    expect(told()).toEqual([])
  })

  it("tells the setup, once", async () => {
    const { teamIds, keepers } = drawInColors()
    const setup = {
      vests: [],
      firstMatch: { teamAId: teamIds[0], teamBId: teamIds[1] },
      goalkeepers: [{ slot: { side: "a" }, playerId: keepers[0] }],
    }

    await send("PUT", "/setup", setup)
    expect(told()).toEqual([here(["teams"])])

    await send("PUT", "/setup", setup)
    expect(told()).toEqual([])
  })

  it("tells the format of the night when it changes, once, unless it fails", async () => {
    const { teamIds } = drawInColors(2)
    const choose = (matchFormat: string, expected = 200) =>
      send(
        "PUT",
        "/setup",
        {
          firstMatch: { teamAId: teamIds[0], teamBId: teamIds[1] },
          ...{ goalkeepers: [], matchFormat },
        },
        { expected }
      )
    store.failOn = "saveSetup"
    await choose("single", 500)
    expect(told()).toEqual([])

    store.failOn = null
    await choose("single")
    expect(told()).toEqual([here(["session", "teams"])])
    await choose("single")
    expect(told()).toEqual([])
    await choose("short")
    expect(told()).toEqual([here(["session", "teams"])])
  })

  it("tells the color that the venue gains in each of its open games, once", async () => {
    night.schedule(ANOTHER_SESSION, { status: "drawn" })
    const { teamIds } = drawInColors()
    const vest = { teamId: teamIds[0], name: "Lima", hex: "#AADD00" }
    const save = (addToVenue: boolean) =>
      send("PUT", "/setup", {
        vests: [{ ...vest, addToVenue }],
        firstMatch: { teamAId: teamIds[0], teamBId: teamIds[1] },
        goalkeepers: [],
      })
    await save(false)
    told()

    await save(true)
    expect(told()).toEqual([
      here(["session", "teams"]),
      inAnother(["session", "teams"]),
    ])

    await save(true)
    expect(told()).toEqual([])
  })
})

describe("the match", () => {
  async function start() {
    const { teamIds } = night.drawTeams()
    const { id } = await send(
      "POST",
      "/matches",
      { teamAId: teamIds[0], teamBId: teamIds[1] },
      { expected: 201 }
    )
    const [scorer, passer] = store.tables.members
      .filter(({ teamId }) => teamId === teamIds[0])
      .map(({ playerId }) => playerId)
    return { id: String(id), path: `/matches/${String(id)}`, scorer, passer }
  }

  it("tells the start", async () => {
    const { id } = await start()

    expect(told()).toEqual([here(["session", "match"], { matchId: id })])
  })

  it("tells nothing when the start fails", async () => {
    const { teamIds } = night.drawTeams()
    store.failOn = "startMatch"

    const teams = { teamAId: teamIds[0], teamBId: teamIds[1] }
    await send("POST", "/matches", teams, { expected: 500 })

    expect(told()).toEqual([])
  })

  it("tells each command once, and only when it is saved", async () => {
    const { id, path, scorer, passer } = await start()
    told()
    const commands = [
      [
        "recordEvent",
        "POST",
        "/events",
        {
          type: "goal",
          isPenalty: false,
          clientEventId: GOAL,
          playedS: 60,
          seenPauses: [],
          playerId: scorer,
        },
      ],
      [
        "saveAssist",
        "PUT",
        `/events/${GOAL}/assist`,
        { assistPlayerId: passer },
      ],
      ["savePause", "POST", "/pause", { clientEventId: PAUSE, playedS: 60 }],
      [
        "savePause",
        "POST",
        "/resume",
        { clientEventId: PAUSE, playedS: 60, pausedForS: 0 },
      ],
      ["endMatch", "POST", "/finish", undefined],
    ] as const
    goTo(60)

    for (const [write, method, action, body] of commands) {
      if (action === "/finish") goTo(600)
      store.failOn = write
      await send(method, `${path}${action}`, body, { expected: 500 })
      expect(told()).toEqual([])

      store.failOn = null
      await send(method, `${path}${action}`, body)
      const changes = action === "/finish" ? ["session", "match"] : ["match"]
      expect(told()).toEqual([here(changes, { matchId: id })])

      await send(method, `${path}${action}`, body)
      expect(told()).toEqual([])
    }
  })

  it("tells each correction once, and only when it is saved", async () => {
    const { id, path, scorer, passer } = await start()
    const [SECOND, LATE] = [idOf(903), idOf(904)]
    const goal = (clientEventId: string, playerId?: string) => ({
      ...{ type: "goal", clientEventId, playerId, isPenalty: false },
      ...{ playedS: 0, seenPauses: [] },
    })
    await send("POST", `${path}/events`, goal(GOAL, scorer))
    const corrected = { ...goal(SECOND, passer), assistPlayerId: null }
    const late = { ...corrected, clientEventId: LATE, isOwnGoal: false }
    const undo = `/events/last?clientEventId=${LATE}`
    const inMatch = ["match"]
    const inResult = ["session", "match"]
    const commands = [
      ["voidEvent", "PATCH", `/events/${GOAL}`, corrected, inMatch],
      ["recordEvent", "POST", "/events/late", late, inMatch],
      ["voidEvent", "DELETE", undo, undefined, inMatch],
      ["endMatch", "POST", "/finish", undefined, inResult],
      ["voidEvent", "DELETE", `/events/${SECOND}`, undefined, inResult],
    ] as const
    told()

    for (const [write, method, action, body, changes] of commands) {
      store.failOn = write
      await send(method, `${path}${action}`, body, { expected: 500 })
      expect(told()).toEqual([])

      store.failOn = null
      await send(method, `${path}${action}`, body)
      expect(told()).toEqual([here([...changes], { matchId: id })])

      await send(method, `${path}${action}`, body)
      expect(told()).toEqual([])
    }
  })

  it("tells an event from a device that missed a pause, but not when it is refused", async () => {
    const { id, path, scorer } = await start()
    goTo(60)
    await send("POST", `${path}/pause`, { clientEventId: PAUSE, playedS: 60 })
    goTo(660)
    told()
    const goal = {
      type: "goal",
      isPenalty: false,
      clientEventId: GOAL,
      playedS: 660,
      seenPauses: [PAUSE],
      playerId: scorer,
    }

    await send("POST", `${path}/events`, goal, { expected: 400 })
    expect(told()).toEqual([])

    await send("POST", `${path}/events`, { ...goal, seenPauses: [] })
    expect(told()).toEqual([here(["match"], { matchId: id })])

    await send("POST", `${path}/events`, goal)
    expect(told()).toEqual([])
  })
})
