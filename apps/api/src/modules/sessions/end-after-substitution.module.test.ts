import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const [CHANGE, GOAL, PAUSE] = [eventIdOf(1), eventIdOf(2), eventIdOf(3)]

let night: SessionsNight

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

describe("ending a paused match after a change", () => {
  it.each([
    ["some time later", 200, 200],
    ["with a clock that went back", 90, 100],
  ])(
    "%s closes the pause and everyone's stay in the second of the pause",
    async (_when, finishedAt, endedAt) => {
      const match = await RunningMatch.start(night)
      const [leaving, entering] = [match.player(0), night.queue()[0]]
      vi.setSystemTime(at(60))
      await match.score(match.player(1), GOAL)
      await match.substitute(leaving, entering, CHANGE)
      vi.setSystemTime(at(100))
      const pause = { clientEventId: PAUSE, playedS: 100 }
      expect((await match.send("mila", "POST", "/pause", pause)).status).toBe(
        200
      )

      vi.setSystemTime(at(finishedAt))
      const { body } = await match.finish()

      expect(body).toMatchObject({
        status: "finished",
        endedAt: at(endedAt).toISOString(),
        pauses: [{ resumedAt: at(endedAt).toISOString() }],
      })
      const { participations } = night.store.tables
      const stayOf = (id: string | undefined) =>
        participations.find(({ playerId }) => playerId === id)
      expect(stayOf(leaving)).toMatchObject({ enteredAtS: 0, leftAtS: 60 })
      expect(stayOf(entering)).toMatchObject({ enteredAtS: 60, leftAtS: 100 })
      const others = participations.filter(
        ({ playerId }) => playerId !== leaving
      )
      expect(new Set(others.map(({ leftAtS }) => leftAtS))).toEqual(
        new Set([100])
      )
    }
  )
})
