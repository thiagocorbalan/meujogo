import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { GetAttendance } from "./application/get-attendance.js"
import { answerDeadlineOf } from "./domain/attendance.js"

const session = { groupId: "racha", sessionId: TONIGHT }
const reader = { ...session, userId: "pedro", role: "player" } as const

let night: SessionsNight

beforeEach(async () => {
  night = await SessionsNight.open()
})
afterEach(() => night.close())

describe("reading while someone answers", () => {
  it("tells the hour from before its first read, so that a read that missed the answer is older than what was saved", async () => {
    const { store } = night
    const playerId = night.register("Pedro", { userId: "pedro" })
    let seconds = 0
    const slowMatches = {
      ...{
        findMatch: store.findMatch,
        listParticipations: store.listParticipations,
      },
      listMatches: async () => {
        await store.run(async () => {
          await store.lock(session)
          await store.saveAnswer(
            { ...session, playerId },
            { status: "confirmed", queuePosition: null, changedBy: "pedro" }
          )
        })
        seconds = 60
        return []
      },
    }

    const { players, serverNow } = await new GetAttendance(
      store,
      store,
      slowMatches,
      () => new Date(NOON.getTime() + seconds * 1000)
    ).execute(reader)

    expect(players).toMatchObject([{ id: playerId, status: null }])
    expect(serverNow).toEqual(NOON)
  })

  it("offers the answers of the same hour that it tells", async () => {
    const { store } = night
    const playerId = night.register("Pedro", { userId: "pedro" })
    night.answered(playerId, "declined")
    const startsAt = (await store.find(session))?.startsAt ?? NOON
    const deadline = answerDeadlineOf(startsAt).getTime()
    const readAt = (hour: number) =>
      new GetAttendance(store, store, store, () => new Date(hour)).execute(
        reader
      )

    expect((await readAt(deadline)).me?.answers).toContain("going")
    expect((await readAt(deadline + 1)).me?.answers).not.toContain("going")
  })
})
