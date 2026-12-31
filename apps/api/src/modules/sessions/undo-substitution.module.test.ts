import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import {
  ANOTHER_SESSION,
  NOON,
  SessionsNight,
  TONIGHT,
} from "../../testing/sessions-night.js"

const [CHANGE, SECOND] = [eventIdOf(1), eventIdOf(2)]
const NOT_LAST = { status: 409, body: { code: "not_last_event" } }
const PLACE_TAKEN = {
  status: 409,
  body: { code: "place_taken", message: "A vaga já foi ocupada." },
}

let night: SessionsNight
let match: RunningMatch
let ana: string
let queued: string
let waiting: string
let outsider: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  ana = match.player(0, 0)
  queued = String(night.queue()[0])
  waiting = match.player(2, 0)
  outsider = night.register("Outsider")
  vi.setSystemTime(at(60))
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const teamOf = (index: number) => night.membersOf(String(match.teamIds[index]))

/** Where everybody is, in no order. */
const situation = () => {
  const { answers, players, injuries, participations } = night.store.tables
  const isThere = [0, 1, 2].map((team) => teamOf(team).toSorted())
  return structuredClone({
    isThere,
    injuries,
    registrations: players.map(({ registration }) => registration),
    answers: answers
      .map(({ playerId, sessionId, status, queuePosition }) =>
        [sessionId, playerId, status, queuePosition].join(" ")
      )
      .toSorted(),
    stays: participations
      .map(({ playerId, enteredAtS, leftAtS }) =>
        [playerId, enteredAtS, leftAtS].join(" ")
      )
      .toSorted(),
  })
}

const operate = (
  playerId: string,
  status: string,
  expected: number = 200
): Promise<void> =>
  night
    .send("mila", "PUT", `/attendance/${playerId}`, { status })
    .then((answer) => expect(answer.status).toBe(expected))

/** As who recovered and then answered that is not going. */
const moveAway = (playerId: string) => {
  const { tables } = night.store
  tables.answers = tables.answers.map((answer) =>
    answer.playerId === playerId ? { ...answer, status: "declined" } : answer
  )
}

describe("undoing a change gives everything back (RN-073)", () => {
  const CASES = [
    ["none", "temporary"],
    ["none", "permanent"],
    ["injury", "permanent"],
  ] as const

  it.each(
    CASES.flatMap(([reason, type]) =>
      (["queue", "team", "group"] as const).map(
        (origin) => [reason, type, origin] as const
      )
    )
  )("%s, %s, from the %s", async (reason, type, origin) => {
    night.enqueue(["Last"])
    night.schedule(ANOTHER_SESSION)
    night.answered(ana, "queued", {
      ...{ sessionId: ANOTHER_SESSION, queuePosition: 4 },
    })
    const entering = { queue: queued, team: waiting, group: outsider }[origin]
    const before = situation()

    const { status } = await match.substitute(ana, entering, CHANGE, {
      ...{ reason, type },
    })
    expect(status).toBe(200)
    expect(situation()).not.toEqual(before)
    const { status: undone, body } = await match.undo(CHANGE)

    expect(undone).toBe(200)
    expect(body).toMatchObject({ events: [], voidedEventIds: [CHANGE] })
    expect(situation()).toEqual(before)
  })

  it("repeated, moves nobody again", async () => {
    await match.substitute(ana, queued, CHANGE)
    const first = await match.undo(CHANGE)
    const before = structuredClone(night.store.tables)
    expect(await match.undo(CHANGE)).toEqual(first)
    expect(night.store.tables).toEqual(before)
  })

  it("also of who left hurt without anybody to come in", async () => {
    const before = situation()
    await match.substitute(ana, undefined, CHANGE, { reason: "injury" })
    await match.undo(CHANGE)
    expect(situation()).toEqual(before)
  })
})

describe("undoing after something else changed", () => {
  it("is refused when who came in has another event", async () => {
    await match.substitute(ana, queued, CHANGE)
    await match.score(queued, SECOND, { account: "ana" })
    await expect(match.undo(CHANGE)).resolves.toMatchObject(NOT_LAST)
  })

  it("is refused when somebody took the place in the team", async () => {
    await match.substitute(ana, waiting, CHANGE, { reason: "injury" })
    const promotion = { playerId: queued, teamId: match.teamIds[2] }
    await night.send("mila", "POST", "/queue/promote", promotion)
    const before = structuredClone(night.store.tables)
    await expect(match.undo(CHANGE)).resolves.toMatchObject(PLACE_TAKEN)
    expect(night.store.tables).toEqual(before)
  })

  it("tells that the place was taken only of an injury", async () => {
    await match.substitute(ana, waiting, CHANGE)
    night.store.tables.members.push({
      ...{ groupId: "racha", sessionId: TONIGHT },
      ...{ teamId: String(match.teamIds[2]), playerId: outsider, leftAt: null },
    })

    await expect(match.undo(CHANGE)).resolves.toMatchObject(NOT_LAST)
  })

  it("does not blame the place when who got hurt was moved too", async () => {
    await match.substitute(ana, waiting, CHANGE, { reason: "injury" })
    const promotion = { playerId: queued, teamId: match.teamIds[2] }
    await night.send("mila", "POST", "/queue/promote", promotion)
    moveAway(ana)

    await expect(match.undo(CHANGE)).resolves.toMatchObject(NOT_LAST)
  })

  it("writes and tells nothing when the place in the line was taken", async () => {
    const [keeper, bia] = [String(match.keepers[0]), match.player(0, 1)]
    const [HURT, BACK] = [SECOND, eventIdOf(3)]
    await match.changeGoalkeeper(ana, CHANGE, {
      ...{ outPlayerId: keeper, replacementPlayerId: queued },
    })
    await match.substitute(bia, undefined, HURT, { reason: "injury" })
    await match.changeGoalkeeper(keeper, BACK, {
      ...{ account: "ana", outPlayerId: ana, replacementPlayerId: ana },
    })
    const before = structuredClone(night.store.tables)
    night.store.published = []

    await expect(match.undo(HURT)).resolves.toEqual(PLACE_TAKEN)

    expect(night.store.tables).toEqual(before)
    expect(night.store.published).toEqual([])

    moveAway(bia)
    await expect(match.undo(HURT)).resolves.toMatchObject(NOT_LAST)
  })

  it("is refused when another goalkeeper took the last place there was", async () => {
    const keeper = String(match.keepers[0])
    const third = night.register("Keeper 3", { position: "goalkeeper" })
    await operate(third, "confirmed", 409)
    await match.substitute(keeper, undefined, CHANGE, { reason: "injury" })
    await operate(third, "confirmed")
    const before = structuredClone(night.store.tables)

    await expect(match.undo(CHANGE)).resolves.toMatchObject(PLACE_TAKEN)

    expect(night.store.tables).toEqual(before)
    await operate(third, "declined")
    expect((await match.undo(CHANGE)).status).toBe(200)
    expect(night.answerOf(keeper)).toBe("confirmed")
  })

  it("is refused when who left said that is not going", async () => {
    await match.substitute(ana, queued, CHANGE)
    await operate(ana, "declined")
    await expect(match.undo(CHANGE)).resolves.toMatchObject(NOT_LAST)
  })

  it("sends to the end of the queue whose place was taken", async () => {
    await match.substitute(ana, queued, CHANGE)
    const { answers } = night.store.tables
    night.store.tables.answers = answers.filter(
      ({ playerId }) => playerId !== ana
    )
    night.answered(outsider, "queued", { queuePosition: 1 })
    night.answered(ana, "queued", { queuePosition: 2 })

    expect((await match.undo(CHANGE)).status).toBe(200)

    expect(night.queue()).toEqual([outsider, queued])
  })

  it("leaves as they are the other games where the answer changed", async () => {
    night.schedule(ANOTHER_SESSION)
    night.answered(ana, "confirmed", { sessionId: ANOTHER_SESSION })
    await match.substitute(ana, queued, CHANGE, { reason: "injury" })
    const { answers } = night.store.tables
    night.store.tables.answers = answers.map((answer) =>
      answer.sessionId === ANOTHER_SESSION
        ? { ...answer, status: "declined" }
        : answer
    )

    expect((await match.undo(CHANGE)).status).toBe(200)

    expect(night.answerOf(ana, ANOTHER_SESSION)).toBe("declined")
    expect(night.registrationOf(ana)).toBe("active")
    expect(night.store.tables.injuries).toEqual([])
  })
})

describe("the games that have not started", () => {
  it.each([
    ["none", 0],
    ["injury", 1],
  ])("are locked only by an injury (%s)", async (reason, times) => {
    const lock = vi.spyOn(night.store, "lockWithNotStarted")
    await match.substitute(ana, queued, CHANGE, { reason })
    expect(lock).toHaveBeenCalledTimes(times)
    expect((await match.undo(CHANGE)).status).toBe(200)
    expect(lock).toHaveBeenCalledTimes(times * 2)
  })
})

describe("undoing an event that was still being recorded", () => {
  /** The first read comes before the lock, which waits for who records it. */
  const notYetThere = () =>
    vi.spyOn(night.store, "listEvents").mockResolvedValueOnce([])

  it.each([
    ["a goal", () => match.score(ana, CHANGE)],
    ["a change", () => match.substitute(ana, queued, CHANGE)],
  ])("waits for %s", async (_what, record) => {
    await record()
    notYetThere()
    const { status, body } = await match.undo(CHANGE)
    expect(status).toBe(200)
    expect(body.voidedEventIds).toEqual([CHANGE])
  })

  it("asks to try again after an injury, which needs the other games", async () => {
    await match.substitute(ana, queued, CHANGE, { reason: "injury" })
    const before = structuredClone(night.store.tables)
    const lock = vi.spyOn(night.store, "lockWithNotStarted")
    notYetThere()

    await expect(match.undo(CHANGE)).resolves.toMatchObject({
      ...{ status: 503, body: { code: "session_busy" } },
    })

    expect(lock).not.toHaveBeenCalled()
    expect(night.store.tables).toEqual(before)
    expect((await match.undo(CHANGE)).status).toBe(200)
  })
})
