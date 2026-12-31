import { MAX_PAUSES, matchSchema, type Match } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { InMemoryAttendance } from "../../testing/in-memory-attendance.js"
import {
  NOON,
  SessionsNight,
  TONIGHT,
  UNKNOWN_ID,
  idOf,
} from "../../testing/sessions-night.js"

const PAUSE = idOf(902)

let night: SessionsNight
let store: InMemoryAttendance
let teamIds: string[]
let keepers: string[]

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  store = night.store
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const at = (second: number) => new Date(NOON.getTime() + second * 1000)
const goTo = (second: number) => vi.setSystemTime(at(second))
const team = (index: number) => String(teamIds[index])

const settle = (matchId: string, choice: object, account = "mila") =>
  night.send(account, "POST", `/matches/${matchId}/tiebreak`, choice)
/** The end that the screen shows is, by default, the first one. */
const advance = (
  matchId: string,
  teamId: string,
  { endedAt = at(600), account = "mila" } = {}
) =>
  settle(
    matchId,
    { action: "advance", teamId, endedAt: endedAt.toISOString() },
    account
  )
const cancel = (matchId: string, endedAt = at(600)) =>
  settle(matchId, { action: "cancel", endedAt: endedAt.toISOString() })
const finish = (matchId: string) =>
  night.send("ana", "POST", `/matches/${matchId}/finish`)

function matchIn({ status, body }: { status: number; body: unknown }): Match {
  expect(status).toBe(200)
  expect(matchSchema.parse(body)).toEqual(body)
  return body as Match
}

/** The first match, that ends 0 to 0 at its second 600. */
async function drawnMatch({ paused = false, teamCount = 3 } = {}) {
  ;({ teamIds, keepers } = night.drawTeams({}, teamCount))
  const { body } = await night.send("mila", "POST", "/matches", {
    teamAId: team(0),
    teamBId: team(1),
  })
  const matchId = String(body.id)
  if (paused) {
    goTo(400)
    await night.send("mila", "POST", `/matches/${matchId}/pause`, {
      clientEventId: PAUSE,
      playedS: 400,
    })
  }
  goTo(600)
  await finish(matchId)
  return matchId
}

async function expectRefused(
  call: () => ReturnType<typeof settle>,
  status: number,
  error: object
) {
  const before = structuredClone(store.tables)
  expect(await call()).toMatchObject({ status, body: error })
  expect(store.tables).toEqual(before)
}

const NOT_AWAITING = {
  code: "not_awaiting_tiebreak",
  message: "Essa partida não está esperando desempate.",
}

const END_CHANGED = {
  code: "match_end_changed",
  message: "A partida foi encerrada de novo. Confira antes de continuar.",
}

describe("choosing who stays", () => {
  it("finishes the match as it was when it ended, and the chosen team plays next", async () => {
    const matchId = await drawnMatch({ paused: true })
    const [goalkeeper = "", improvised = ""] = [
      keepers[0],
      night.membersOf(team(2))[0],
    ]
    const setup = {
      ...{ groupId: "racha", sessionId: TONIGHT },
      firstMatch: { teamAId: team(0), teamBId: team(1) },
    }
    const goalkeepers = [{ slot: { side: "a" as const }, playerId: goalkeeper }]
    store.tables.setups = [{ ...setup, goalkeepers }]
    const ref = { groupId: "racha", sessionId: TONIGHT, matchId }
    store.tables.participations.push(
      ...[goalkeeper, improvised].map((playerId, index) => ({
        ...{ ...ref, id: playerId, playerId, teamId: team(index) },
        ...{ role: "goalkeeper" as const, enteredAtS: 0, leftAtS: null },
      }))
    )
    goTo(900)

    const match = matchIn(await advance(matchId, team(1)))

    expect(match).toMatchObject({
      status: "finished",
      advancingTeamId: team(1),
      endedAt: at(600).toISOString(),
      endedBy: null,
      pauses: [{ resumedAt: at(600).toISOString() }],
    })
    expect(store.tables.participations.map(({ leftAtS }) => leftAtS)).toEqual(
      store.tables.participations.map(() => 400)
    )
    expect(store.tables.setups[0]?.goalkeepers).toEqual(goalkeepers)
    const { body } = await night.send("pedro", "GET", "/next-match")
    expect(body).toMatchObject({
      step: "ready",
      suggestion: { reason: "chosen_stays" },
      waitingTeams: [{ id: team(0) }],
    })
  })

  it("repeating the team changes nothing, and another one is too late", async () => {
    const matchId = await drawnMatch()
    await advance(matchId, team(1))
    const saved = structuredClone(store.tables)

    matchIn(await advance(matchId, team(1)))
    expect(store.tables).toEqual(saved)
    await expectRefused(() => advance(matchId, team(0)), 409, NOT_AWAITING)
    await expectRefused(() => cancel(matchId), 409, NOT_AWAITING)
  })

  it("two operators at once choose one team", async () => {
    const matchId = await drawnMatch()
    const answers = await Promise.all([
      advance(matchId, team(0)),
      advance(matchId, team(1), { account: "ana" }),
    ])
    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409])
  })

  it("does not settle a draw that came after the one that the person saw", async () => {
    const matchId = await drawnMatch()
    await cancel(matchId)
    goTo(800)
    await finish(matchId)

    await expectRefused(() => advance(matchId, team(0)), 409, END_CHANGED)
    matchIn(await advance(matchId, team(0), { endedAt: at(800) }))
  })

  it("refuses a team that did not play", async () => {
    const matchId = await drawnMatch()
    for (const teamId of [team(2), UNKNOWN_ID]) {
      await expectRefused(() => advance(matchId, teamId), 400, {
        details: { fields: { teamId: ["Esse time não jogou essa partida."] } },
      })
    }
  })

  it("has nothing to choose with two teams", async () => {
    const matchId = await drawnMatch({ teamCount: 2 })
    await expectRefused(() => advance(matchId, team(0)), 409, NOT_AWAITING)
  })

  it("undoes the choice when a write fails", async () => {
    const matchId = await drawnMatch()
    store.failOn = "settleMatch"
    await expectRefused(() => advance(matchId, team(0)), 500, {})
  })
})

describe("cancelling the end", () => {
  it("goes on from the time of the end, as if nobody had ended it", async () => {
    const matchId = await drawnMatch()
    goTo(900)
    const { body } = await night.send("pedro", "GET", `/matches/${matchId}`)
    expect(body.canReopen).toBe(true)

    const match = matchIn(await cancel(matchId))

    expect(match).toMatchObject({
      status: "in_progress",
      endedAt: null,
      endedBy: null,
      pauses: [
        { pausedAt: at(600).toISOString(), resumedAt: at(900).toISOString() },
      ],
    })
    goTo(910)
    await finish(matchId)
    await advance(matchId, team(0), { endedAt: at(910) })
    expect(store.tables.participations[0]?.leftAtS).toBe(610)
  })

  it("comes back paused when it was, without another pause", async () => {
    const matchId = await drawnMatch({ paused: true })
    goTo(900)
    expect(matchIn(await cancel(matchId)).pauses).toEqual([
      {
        clientEventId: PAUSE,
        pausedAt: at(400).toISOString(),
        resumedAt: null,
      },
    ])
  })

  it("repeating it changes nothing", async () => {
    const matchId = await drawnMatch()
    await cancel(matchId)
    const saved = structuredClone(store.tables)
    matchIn(await cancel(matchId))
    expect(store.tables).toEqual(saved)
  })

  it("repeating it does not undo an end that came after it", async () => {
    const matchId = await drawnMatch()
    goTo(700)
    await cancel(matchId)
    goTo(800)
    const { endedAt } = matchIn(await finish(matchId))

    await expectRefused(() => cancel(matchId), 409, END_CHANGED)
    const { status } = matchIn(await cancel(matchId, new Date(String(endedAt))))
    expect(status).toBe("in_progress")
  })

  it("goes beyond the pauses that people can make, up to a limit of its own", async () => {
    const matchId = await drawnMatch()
    const paused = (length: number) => {
      store.tables.matches = store.tables.matches.map((match) => ({
        ...match,
        pauses: Array.from({ length }, (_, index) => ({
          clientEventId: idOf(2000 + index),
          pausedAt: at(1),
          resumedAt: at(1),
          resumeReceivedAt: at(1),
        })),
      }))
    }

    paused(MAX_PAUSES)
    await expectRefused(() => cancel(matchId), 409, {
      code: "too_many_reopenings",
      message: "Essa partida já voltou vezes demais. Escolha quem fica.",
    })
    paused(MAX_PAUSES - 1)
    expect(matchIn(await cancel(matchId)).pauses).toHaveLength(MAX_PAUSES)
    const { status, body } = await night.send(
      "mila",
      "POST",
      `/matches/${matchId}/pause`,
      { clientEventId: PAUSE, playedS: 600 }
    )
    expect([status, body.code]).toEqual([409, "too_many_pauses"])
  })
})

describe("who ended the match (UC-18)", () => {
  const endedBy = async (matchId: string, account = "pedro") => {
    const { body } = await night.send(account, "GET", `/matches/${matchId}`)
    return matchSchema.parse(body).endedBy
  }

  it("shows the player of the group, and says when it is who asks", async () => {
    night.register("Ana Lima", { userId: "ana", nickname: "Aninha" })
    const matchId = await drawnMatch()
    expect(await endedBy(matchId)).toEqual({ name: "Aninha", isMe: false })
    expect(await endedBy(matchId, "ana")).toEqual({
      name: "Aninha",
      isMe: true,
    })
  })

  it("without a player shows the name of the account, and never its id or e-mail", async () => {
    store.accountNames = { ana: "Ana da Conta" }
    const matchId = await drawnMatch()
    expect(await endedBy(matchId)).toEqual({
      name: "Ana da Conta",
      isMe: false,
    })
  })

  it("is nobody when the account has no name or was deleted", async () => {
    const matchId = await drawnMatch()
    expect(await endedBy(matchId)).toBeNull()
    store.tables.matches = store.tables.matches.map((match) => ({
      ...match,
      endedBy: null,
    }))
    expect(await endedBy(matchId)).toBeNull()
  })

  it("keeps the first one when another person repeats the end", async () => {
    store.accountNames = { ana: "Ana", olga: "Olga" }
    const matchId = await drawnMatch()
    await night.send("olga", "POST", `/matches/${matchId}/finish`)
    expect((await endedBy(matchId))?.name).toBe("Ana")
  })
})
