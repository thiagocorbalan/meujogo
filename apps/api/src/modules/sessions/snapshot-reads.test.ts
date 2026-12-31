import { afterEach, beforeEach, expect, it } from "vitest"
import { ReadLog } from "../../testing/read-log.js"
import { RunningMatch } from "../../testing/running-match.js"
import { NOON, SessionsNight, TONIGHT } from "../../testing/sessions-night.js"
import { GetMatch } from "./application/get-match.js"

const session = { groupId: "racha", sessionId: TONIGHT }

let night: SessionsNight
let log: ReadLog

beforeEach(async () => {
  night = await SessionsNight.open()
  log = new ReadLog()
})
afterEach(() => night.close())

it("reads the match in one snapshot, and the clock before it", async () => {
  const { id: matchId } = await RunningMatch.start(night)
  const store = log.noting(night.store)

  const { serverNow } = await new GetMatch(
    log.snapshot,
    store,
    store,
    store,
    store,
    store,
    log.clockAt(NOON)
  ).execute({ ...session, matchId }, "mila")

  expect(serverNow).toEqual(NOON)
  expect(log.steps).toEqual([
    "now",
    "snapshot",
    "find",
    "read",
    "readSetup",
    "listParticipations",
    "findMatch",
    "listEvents",
    "listMatches",
    "over",
  ])
})
