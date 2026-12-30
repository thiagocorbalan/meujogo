import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import {
  NOON,
  SessionsNight,
  UNKNOWN_ID,
} from "../../testing/sessions-night.js"

const [GOAL, SECOND] = [eventIdOf(1), eventIdOf(2)]
const NOT_LAST = {
  status: 409,
  body: {
    code: "not_last_event",
    message: "Esse não é mais o seu último lance.",
  },
}

let night: SessionsNight
let match: RunningMatch
let ana: string
let bia: string

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  ana = match.player(0, 0)
  bia = match.player(0, 1)
  vi.setSystemTime(at(60))
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

const undo = (clientEventId: string, account = "mila") =>
  match.send(account, "DELETE", `/events/last?clientEventId=${clientEventId}`)
const historyOf = (clientEventId: string) =>
  night.store.tables.events.find(
    ({ event }) => event.clientEventId === clientEventId
  )?.event

describe("DELETE /events/last", () => {
  it("voids the last goal with its assist, and gives the score back", async () => {
    const recorded = await match.score(ana, GOAL, { assistPlayerId: bia })
    expect(recorded.body.undoableEventId).toBe(GOAL)
    expect((await match.read("ana")).body.undoableEventId).toBeNull()

    const { status, body } = await undo(GOAL)

    expect(status).toBe(200)
    expect(body).toMatchObject({
      events: [],
      voidedEventIds: [GOAL],
      undoableEventId: null,
      score: { a: 0, b: 0 },
    })
    expect(historyOf(GOAL)).toMatchObject({
      isVoided: true,
      recordedBy: "mila",
      voidedBy: "mila",
      relatedPlayerId: bia,
    })
    expect(JSON.stringify(body)).not.toMatch(/mila|voidedBy|recordedBy"/)
  })

  it("answers the same when repeated, and undoes no other", async () => {
    await match.score(ana, GOAL)
    await match.score(bia, SECOND)
    const first = await undo(SECOND)
    expect(await undo(SECOND)).toEqual(first)
    expect(first.body).toMatchObject({ events: [{ id: GOAL }] })

    await expect(undo(GOAL)).resolves.toEqual(NOT_LAST)
    await match.finish()
    expect((await undo(SECOND)).body.events).toMatchObject([{ id: GOAL }])
  })

  it("refuses the event of somebody else, also for the admin", async () => {
    await match.score(ana, GOAL)
    await expect(undo(GOAL, "ana")).resolves.toEqual(NOT_LAST)
  })

  it("refuses one that the admin voided, and one of a match that ended", async () => {
    await match.score(ana, GOAL)
    await match.send("ana", "DELETE", `/events/${GOAL}`)
    await expect(undo(GOAL)).resolves.toEqual(NOT_LAST)

    await match.score(ana, SECOND)
    await match.finish()
    await expect(undo(SECOND)).resolves.toEqual(NOT_LAST)
    expect(historyOf(SECOND)?.isVoided).toBe(false)
  })

  it("answers 404 to an event that the match does not have", async () => {
    await match.score(ana, GOAL)
    expect((await undo(UNKNOWN_ID)).status).toBe(404)
  })

  it("asks which event it is", async () => {
    await expect(
      match.send("mila", "DELETE", "/events/last")
    ).resolves.toMatchObject({
      status: 400,
      body: { details: { fields: { clientEventId: ["Lance inválido."] } } },
    })
  })
})
