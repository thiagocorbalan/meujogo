import type { Match } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const [BEFORE, INSIDE, AFTER, UNDONE, CHANGE, PAUSE, BACK] = [
  1, 2, 3, 4, 5, 6, 7,
].map(eventIdOf) as [string, string, string, string, string, string, string]

let night: SessionsNight
let match: RunningMatch
let entering: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

/** Somebody scores and changes who plays, without knowing that the time stopped at 300. */
async function playUnaware(winnerIsB = false) {
  match = await RunningMatch.start(night)
  entering = String(night.queue()[0])
  const scorer = match.player(0, 1)
  await scoreAt(200, scorer, BEFORE)
  await scoreAt(330, winnerIsB ? scorer : match.player(1), INSIDE)
  await scoreAt(340, scorer, UNDONE)
  expect((await match.undo(UNDONE)).status).toBe(200)
  vi.setSystemTime(at(360))
  await match.substitute(match.player(0), entering, CHANGE, { playedS: 360 })
}

async function scoreAt(second: number, playerId: string, eventId: string) {
  vi.setSystemTime(at(second))
  const { status } = await match.score(playerId, eventId, { playedS: second })
  expect(status).toBe(200)
}

function pauseAt(arrivesAt: number) {
  vi.setSystemTime(at(arrivesAt))
  const pause = { clientEventId: PAUSE, playedS: 300 }
  return match.send("ana", "POST", "/pause", pause)
}

function resumeAt(arrivesAt: number, pausedForS = 120) {
  vi.setSystemTime(at(arrivesAt))
  const end = { clientEventId: PAUSE, playedS: 300, pausedForS }
  return match.send("ana", "POST", "/resume", end)
}

const savedMinutes = () =>
  Object.fromEntries(
    night.store.tables.events.map(({ event }) => [
      event.clientEventId,
      event.minuteS,
    ])
  )
const savedStay = (playerId: string) => {
  const { participations } = night.store.tables
  return participations.find((stay) => stay.playerId === playerId)
}
const shownMinutes = ({ events }: Match) => events.map(({ minuteS }) => minuteS)

const RECORDED = {
  ...{ [BEFORE]: 200, [INSIDE]: 330 },
  ...{ [UNDONE]: 340, [CHANGE]: 360 },
}
const STOPPED = {
  ...{ [BEFORE]: 200, [INSIDE]: 300 },
  ...{ [UNDONE]: 300, [CHANGE]: 300 },
}

describe("a pause that arrives late (RN-072)", () => {
  it("shows nothing beyond where the time stopped, and keeps what was recorded", async () => {
    await playUnaware()

    const { body } = await pauseAt(480)

    expect(shownMinutes(body)).toEqual([200, 300, 300])
    for (const { enteredAtS, leftAtS } of body.participations) {
      expect(Math.max(enteredAtS, leftAtS ?? 0)).toBeLessThanOrEqual(300)
    }
    expect((await match.read()).body.events).toEqual(
      body.events.map((event: object) => ({ ...event, recordedByMe: false }))
    )
    expect(savedMinutes()).toEqual(RECORDED)
    expect(savedStay(entering)).toMatchObject({ enteredAtS: 360 })
  })

  it("corrects the seconds once when it is over, and tells it once", async () => {
    await playUnaware()
    await scoreAt(480, entering, AFTER)
    await pauseAt(490)
    const before = structuredClone(night.store.tables.events)
    night.store.published.length = 0

    const { body } = await resumeAt(490)

    const corrected = { ...STOPPED, [AFTER]: 360 }
    expect(night.store.tables.events).toEqual(
      before.map((row) => ({
        ...row,
        event: { ...row.event, minuteS: corrected[row.event.clientEventId] },
      }))
    )
    expect(shownMinutes(body)).toEqual([200, 300, 300, 360])
    expect(body.score).toEqual({ a: 2, b: 1 })
    expect(night.store.published).toMatchObject([{ changes: ["match"] }])

    const after = structuredClone(night.store.tables)
    expect((await resumeAt(700)).status).toBe(200)
    expect((await pauseAt(700)).status).toBe(200)
    expect(night.store.tables).toEqual(after)
    expect(night.store.published).toHaveLength(1)
  })

  it("keeps everything as it was when the correction fails", async () => {
    await playUnaware()
    await pauseAt(480)
    const before = structuredClone(night.store.tables)
    night.store.published.length = 0
    night.store.failOn = "correctMinutes"

    expect((await resumeAt(480)).status).toBe(500)

    expect(night.store.tables).toEqual(before)
    expect(night.store.published).toEqual([])
  })

  it("lets the admin correct a goal of who came in, scored while it was open", async () => {
    await playUnaware()
    await pauseAt(480)
    vi.setSystemTime(at(485))
    const seen = { playedS: 300, seenPauses: [PAUSE] }
    const marked = await match.score(entering, AFTER, seen)
    expect(shownMinutes(marked.body)).toEqual([200, 300, 300, 300])

    await resumeAt(490, 40)

    expect(savedStay(entering)).toMatchObject({ enteredAtS: 320 })
    expect(savedMinutes()).toMatchObject({ [AFTER]: 320 })
    const { status } = await match.send("ana", "PATCH", `/events/${AFTER}`, {
      ...{ type: "own_goal", clientEventId: BACK, playerId: entering },
    })
    expect(status).toBe(200)
  })

  it("moves the goal with the assist of who came in after it", async () => {
    await playUnaware(true)
    await pauseAt(480)
    const assist = { assistPlayerId: entering }
    const path = `/events/${INSIDE}/assist`
    expect((await match.send("ana", "PUT", path, assist)).status).toBe(200)

    await resumeAt(490, 40)

    expect(savedMinutes()).toMatchObject({ [INSIDE]: 320, [CHANGE]: 320 })
  })

  it("takes a change that another device made while it was open", async () => {
    await playUnaware()
    await pauseAt(480)
    vi.setSystemTime(at(485))
    const returned = await match.substitute(entering, match.player(0), BACK, {
      ...{ playedS: 300, seenPauses: [PAUSE], type: "temporary" },
    })
    expect(returned.status).toBe(200)

    await resumeAt(490)

    expect(savedMinutes()).toEqual({ ...STOPPED, [BACK]: 300 })
    expect(savedStay(entering)).toMatchObject({
      ...{ enteredAtS: 300, leftAtS: 300 },
    })
    expect(match.onField(0)).toContain(match.player(0))
    expect(match.onField(0)).not.toContain(entering)
  })
})

describe("a match that ends paused, with a pause that arrived late", () => {
  const endedSeconds = () => {
    const { participations } = night.store.tables
    return new Set(participations.map(({ leftAtS }) => leftAtS))
  }

  it("corrects the seconds with its end", async () => {
    await playUnaware(true)
    await pauseAt(480)
    vi.setSystemTime(at(600))

    const { body } = await match.finish()

    expect(body).toMatchObject({ status: "finished", score: { a: 2, b: 0 } })
    expect(savedMinutes()).toEqual(STOPPED)
    expect(endedSeconds()).toEqual(new Set([300]))
  })

  it("keeps them while the tiebreak may still go back to the match", async () => {
    await playUnaware()
    await pauseAt(480)
    vi.setSystemTime(at(600))
    const { body } = await match.finish()
    expect(body.status).toBe("awaiting_tiebreak")
    expect(shownMinutes(body)).toEqual([200, 300, 300])
    expect(savedMinutes()).toEqual(RECORDED)

    const choice = { action: "cancel", endedAt: body.endedAt }
    const reopened = await match.send("ana", "POST", "/tiebreak", choice)
    expect(reopened.body.status).toBe("in_progress")
    expect(savedMinutes()).toEqual(RECORDED)

    // Less than the 60 seconds between the pause and the change.
    await resumeAt(700, 40)
    expect(savedMinutes()).toEqual({ ...STOPPED, [CHANGE]: 320 })
    expect(savedStay(entering)).toMatchObject({ enteredAtS: 320 })
  })

  it("corrects them when somebody is chosen to stay", async () => {
    await playUnaware()
    await pauseAt(480)
    vi.setSystemTime(at(600))
    const { body } = await match.finish()
    const choice = {
      ...{ action: "advance", teamId: match.teamIds[0] },
      endedAt: body.endedAt,
    }

    const settled = await match.send("ana", "POST", "/tiebreak", choice)

    expect(settled.body.status).toBe("finished")
    expect(savedMinutes()).toEqual(STOPPED)
    expect(endedSeconds()).toEqual(new Set([300]))
  })
})

describe("the queue of one device that was without a connection", () => {
  const seen = { playedS: 300, seenPauses: [PAUSE] }

  /** Everything while the time stood still at 300, and the network only came back at 800. */
  async function sendQueue() {
    match = await RunningMatch.start(night)
    entering = String(night.queue()[0])
    const next = match.player(2)
    const [bia, mate] = [match.player(0), match.player(0, 1)]
    vi.setSystemTime(at(800))
    const sent = [
      await match.send("ana", "POST", "/pause", {
        ...{ clientEventId: PAUSE, playedS: 300 },
      }),
      await match.score(mate, BEFORE, { ...seen, account: "ana" }),
      await match.substitute(bia, entering, CHANGE, {
        ...{ ...seen, type: "temporary", account: "ana" },
      }),
      await match.send("ana", "PUT", `/events/${BEFORE}/assist`, {
        assistPlayerId: entering,
      }),
      await match.score(entering, INSIDE, { ...seen, account: "ana" }),
      await match.substitute(mate, next, BACK, {
        ...{ ...seen, type: "temporary", account: "ana" },
      }),
    ]
    expect(sent.filter(({ status }) => status !== 200)).toEqual([])
    return { bia, mate, next }
  }

  const TOUCHED = { [BEFORE]: 300, [CHANGE]: 300, [INSIDE]: 300, [BACK]: 300 }

  it("is recorded in the seconds of then when the match goes on", async () => {
    const { bia, mate, next } = await sendQueue()

    expect((await resumeAt(800)).status).toBe(200)

    expect(savedMinutes()).toEqual(TOUCHED)
    expect(savedStay(bia)).toMatchObject({ enteredAtS: 0, leftAtS: 300 })
    expect(savedStay(entering)).toMatchObject({
      ...{ enteredAtS: 300, leftAtS: null },
    })
    expect(savedStay(mate)).toMatchObject({ enteredAtS: 0, leftAtS: 300 })
    expect(savedStay(next)).toMatchObject({ enteredAtS: 300, leftAtS: null })
  })

  it("is recorded in the seconds of then when the match ends", async () => {
    await sendQueue()

    expect((await match.finish()).body.status).toBe("finished")

    expect(savedMinutes()).toEqual(TOUCHED)
    const { participations } = night.store.tables
    expect(new Set(participations.map(({ leftAtS }) => leftAtS))).toEqual(
      new Set([300])
    )
  })
})
