import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const [GOAL, NEW] = [eventIdOf(1), eventIdOf(2)]

let night: SessionsNight
let match: RunningMatch

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOON })
  night = await SessionsNight.open()
  match = await RunningMatch.start(night)
  vi.setSystemTime(at(60))
  await match.score(match.player(0), GOAL)
})

afterEach(async () => {
  await night.close()
  vi.useRealTimers()
})

type Send = readonly [method: string, action: string, body: () => object]

const COMMANDS: readonly Send[] = [
  [
    "POST",
    "/substitutions",
    () => ({
      ...{ clientEventId: NEW, outPlayerId: match.player(0) },
      ...{ inPlayerId: night.queue()[0], reason: "none", type: "temporary" },
      ...{ playedS: 60, seenPauses: [] },
    }),
  ],
  ["POST", "/tiebreak", () => ({ action: "cancel", endedAt: at(60) })],
  [
    "PATCH",
    `/events/${GOAL}`,
    () => ({
      ...{ type: "own_goal", clientEventId: NEW, playerId: match.player(0) },
    }),
  ],
]

it.each(COMMANDS)(
  "%s %s writes and tells nothing for another account, which is refused before the role",
  async (method, action, body) => {
    const before = structuredClone(night.store.tables)
    night.store.published.length = 0
    const path = `/matches/${match.id}${action}`
    const send = (account: string, sender: string) =>
      night.send(account, method, path, body(), { sender })

    expect((await send("ana", "mila")).status).toBe(409)
    expect((await send("pedro", "ana")).status).toBe(409)
    expect((await send("pedro", "pedro")).status).toBe(403)
    expect(night.store.tables).toEqual(before)
    expect(night.store.published).toEqual([])
  }
)
