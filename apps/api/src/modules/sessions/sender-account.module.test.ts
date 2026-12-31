import { SENDER_ACCOUNT_HEADER } from "@meujogo/shared"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { RunningMatch, at, eventIdOf } from "../../testing/running-match.js"
import { NOON, SessionsNight } from "../../testing/sessions-night.js"

const [GOAL, NEW, PAUSE] = [eventIdOf(1), eventIdOf(2), eventIdOf(3)]
const SEEN = { playedS: 60, seenPauses: [] }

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

const inMatch = (path: string) => () => `/matches/${match.id}${path}`

type Send = readonly [
  method: string,
  path: () => string,
  body: () => object | undefined,
]

const COMMANDS: readonly Send[] = [
  ["POST", inMatch("/pause"), () => ({ clientEventId: PAUSE, playedS: 60 })],
  [
    "POST",
    inMatch("/resume"),
    () => ({ clientEventId: PAUSE, playedS: 60, pausedForS: 0 }),
  ],
  ["POST", inMatch("/finish"), () => undefined],
  [
    "POST",
    inMatch("/events"),
    () => ({
      ...{ type: "own_goal", clientEventId: NEW, playerId: match.player(0) },
      ...SEEN,
    }),
  ],
  [
    "PUT",
    inMatch(`/events/${GOAL}/assist`),
    () => ({ assistPlayerId: match.player(0, 1) }),
  ],
  ["DELETE", inMatch(`/events/last?clientEventId=${GOAL}`), () => undefined],
  [
    "POST",
    inMatch("/events/late"),
    () => ({
      ...{ type: "own_goal", clientEventId: NEW, playerId: match.player(0) },
      minuteS: 30,
    }),
  ],
  [
    "PATCH",
    inMatch(`/events/${GOAL}`),
    () => ({
      ...{ type: "own_goal", clientEventId: NEW, playerId: match.player(0) },
    }),
  ],
  ["DELETE", inMatch(`/events/${GOAL}`), () => undefined],
  [
    "POST",
    inMatch("/tiebreak"),
    () => ({ action: "cancel", endedAt: at(60).toISOString() }),
  ],
  [
    "POST",
    inMatch("/substitutions"),
    () => ({
      ...{ clientEventId: NEW, outPlayerId: match.player(0) },
      ...{ inPlayerId: night.queue()[0], reason: "none", type: "temporary" },
      ...SEEN,
    }),
  ],
  [
    "POST",
    () => "/goalkeeper-changes",
    () => ({
      ...{ clientEventId: NEW, slot: { side: "a" } },
      ...{ outPlayerId: match.keepers[0], inPlayerId: match.player(0) },
      ...{ replacementPlayerId: night.queue()[0] },
      match: { id: match.id, ...SEEN },
    }),
  ],
]

it.each(COMMANDS)(
  "%s of the match changes nothing without the account that marked it (case %#)",
  async (method, path, body) => {
    expect(night.store.tables.events).toHaveLength(1)
    const before = structuredClone(night.store.tables)
    night.store.published.length = 0
    const send = (sender: string | null) =>
      night.send("mila", method, path(), body(), { sender })

    expect(await send("ana")).toMatchObject({
      ...{ status: 409, body: { code: "sender_changed" } },
    })
    expect(await send(null)).toMatchObject({
      status: 400,
      body: {
        code: "validation_failed",
        details: { fields: { [SENDER_ACCOUNT_HEADER]: [expect.any(String)] } },
      },
    })
    expect(night.store.tables).toEqual(before)
    expect(night.store.published).toEqual([])
  }
)
