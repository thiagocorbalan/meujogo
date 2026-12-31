import { beforeEach, describe, expect, test, vi } from "vitest"
import { buildMatchView } from "./build-match-view"
import type { LineupIntent, MatchIntent } from "./command-of"
import { createMatchCommands, REPEATED_TAP_MS, type MatchCommands } from "./create-match-commands"
import { AnswerLost, CommandRefused } from "./match-gateway"
import { matchAt } from "./on-field"
import { squadOf, type NightSquad } from "../../lineup/squad"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"
import { FakeGateway } from "./testing/fake-gateway"
import { exampleSquad, OUTSIDE } from "./testing/squad"

const { KEEPER_A, ANA, BIA } = PLAYERS
const { GIL, KIM } = OUTSIDE
const FATIGUE: LineupIntent = {
  type: "substitution",
  outPlayerId: BIA,
  inPlayerId: GIL,
  reason: "fatigue",
  isTemporary: true,
}

let deviceMs: number
let sleptMs: number
let server: Parameters<typeof buildMatchView>[0]
let gateway: FakeGateway
let commands: MatchCommands
const onFailure = vi.fn()

beforeEach(() => {
  let created = 0
  deviceMs = 60_000
  sleptMs = 0
  onFailure.mockReset()
  server = { match: exampleMatch(), assistsEnabled: true, squad: exampleSquad() }
  gateway = new FakeGateway(server.match)
  commands = createMatchCommands({
    gateway,
    now: () => ({ ms: deviceMs, wallMs: deviceMs + sleptMs }),
    newId: () => idOf((created += 1) + 100),
    readServer: () => server,
    storeMatch: async (match) => {
      server = { ...server, match }
    },
    onFailure,
    onForgotten: () => {},
  })
})

const shown = () => buildMatchView(server, commands.getSnapshot().pending)
const idsOf = (side: "a" | "b") => shown().teams[side].players.map(({ id }) => id)
const arrive = () => new Promise((resolve) => setTimeout(resolve))

function submitAfter(seconds: number, intent: MatchIntent) {
  deviceMs += seconds * 1000
  return commands.submit(intent)
}

describe("somebody who comes in", () => {
  test("is on the screen at once, in the place of who left, and can score", () => {
    submitAfter(0, FATIGUE)
    expect(idsOf("a")).toEqual([KEEPER_A, ANA, GIL])
    expect(shown().people.map(({ id }) => id)).toContain(GIL)

    expect(submitAfter(5, { type: "goal", playerId: GIL, isPenalty: false }).status).toBe("sent")
    expect(shown().score).toEqual({ a: 1, b: 0 })
    expect(submitAfter(5, { type: "goal", playerId: BIA, isPenalty: false }).status).toBe("refused")
  })

  test("goes to the server with the second and the squad of the tap", async () => {
    submitAfter(0, FATIGUE)
    await arrive()

    const squad = squadOf(exampleSquad(), { reservedGoalkeeperIds: [] })
    expect(gateway.sent).toEqual([{ ...FATIGUE, clientEventId: idOf(101), playedS: 60, seenPauses: [], squad }])
  })

  test("leaves the screen when it is undone, and who left is back", () => {
    submitAfter(0, FATIGUE)
    submitAfter(1, { type: "undo", targetId: idOf(101) })
    expect(idsOf("a")).toEqual([KEEPER_A, ANA, BIA])
  })

  test("with the player who scored before still in that second", () => {
    submitAfter(0, { type: "goal", playerId: BIA, isPenalty: false })
    submitAfter(10, FATIGUE)
    const idsAt = (minuteS: number | null) => matchAt(shown(), minuteS, deviceMs + 60_000).teams.a.players.map(({ id }) => id)

    expect(idsAt(60)).toEqual([KEEPER_A, ANA, BIA])
    expect(idsAt(100)).toEqual([KEEPER_A, ANA, GIL])
    expect(idsAt(null)).toEqual([KEEPER_A, ANA, BIA, GIL])
  })
})

test("each time that somebody comes back or leaves again can be undone, and done again", async () => {
  /** Who is in the place of Bia once the server recorded it. */
  async function placeAfter(intent: MatchIntent) {
    expect(submitAfter(10, intent).status).toBe("sent")
    await arrive()
    gateway.accept(shown())
    await arrive()
    return idsOf("a").at(-1)
  }

  const back: LineupIntent = { ...FATIGUE, outPlayerId: GIL, inPlayerId: BIA }
  const steps = [
    { step: FATIGUE, from: BIA, to: GIL },
    { step: back, from: GIL, to: BIA },
    { step: FATIGUE, from: BIA, to: GIL },
    { step: back, from: GIL, to: BIA },
  ]
  for (const { step, from, to } of steps) {
    expect(await placeAfter(step)).toBe(to)
    const { participations, undoableEventId } = shown()
    expect(await placeAfter({ type: "undo", targetId: undoableEventId! })).toBe(from)
    expect(await placeAfter(step)).toBe(to)
    expect(shown().participations).toHaveLength(participations.length)
  }
  expect(shown().events).toHaveLength(steps.length)
})

describe("undoing an injury whose place somebody else took meanwhile", () => {
  const playersOf = (ids: string[], keeperId: string) =>
    ids.map((id) => {
      const player = exampleSquad().players.find((one) => one.id === id)!
      return { ...player, role: id === keeperId ? ("goalkeeper" as const) : ("outfield" as const) }
    })
  const hurtId = idOf(101)

  async function record(intent: LineupIntent) {
    submitAfter(10, intent)
    await arrive()
    gateway.accept({ ...shown(), undoableEventId: hurtId })
    await arrive()
  }

  /** Bia got hurt, and another operator sent Ana from the goal to the line. */
  beforeEach(async () => {
    const { a, b } = exampleMatch().teams
    const teams = { a: { ...a, players: playersOf([ANA, BIA, GIL], ANA) }, b }
    server = { ...server, match: exampleMatch({ teams }) }
    await record({ type: "injury", outPlayerId: BIA })
    const slot = { side: "a" } as const
    await record({ type: "goalkeeper_change", slot, outPlayerId: ANA, inPlayerId: KIM, replacementPlayerId: ANA })
    expect(idsOf("a")).toEqual([KIM, ANA, GIL])
  })

  test("is refused at once, and not sent", () => {
    expect(submitAfter(10, { type: "undo", targetId: hurtId })).toEqual({ status: "refused" })
    expect(onFailure.mock.calls).toMatchObject([[{ error: { code: "not_last_event" } }]])
  })

  test("is taken back when only the server knows how many fit in the line", async () => {
    server = { ...server, squad: undefined }
    submitAfter(10, { type: "undo", targetId: hurtId })
    expect(idsOf("a")).toContain(BIA)
    await arrive()
    gateway.answer({ status: "rejected", code: "not_last_event", message: "Esse não é mais o seu último lance." })
    await arrive()

    expect(idsOf("a")).toEqual([KIM, ANA, GIL])
    expect(shown().events).toHaveLength(2)
    expect(onFailure.mock.calls).toMatchObject([[{ command: { type: "undo" }, error: { code: "not_last_event" } }]])
  })
})

test("an injury without anybody to come in leaves the team one short", () => {
  submitAfter(0, { type: "injury", outPlayerId: BIA })
  expect(idsOf("a")).toEqual([KEEPER_A, ANA])
})

test("who left the goal goes first to the line, and the new goalkeeper is the first of the team", () => {
  submitAfter(0, {
    type: "goalkeeper_change",
    slot: { side: "a" },
    outPlayerId: KEEPER_A,
    inPlayerId: KIM,
  })
  expect(idsOf("a")).toEqual([KIM, ANA, BIA])
  expect(shown().teams.a.players[0]?.role).toBe("goalkeeper")
})

test("nothing is sent before it is known who can come in", () => {
  server = { ...server, squad: undefined }
  expect(submitAfter(0, FATIGUE)).toEqual({ status: "ignored" })
})

test("the second tap is ignored, and never told as a refusal", () => {
  submitAfter(0, FATIGUE)
  deviceMs += REPEATED_TAP_MS
  expect(commands.submit(FATIGUE)).toEqual({ status: "ignored" })
  expect(onFailure).not.toHaveBeenCalled()
})

test("asked again after an answer that was lost, it goes with the same identity, whatever the squad is now", async () => {
  submitAfter(0, FATIGUE)
  await arrive()
  gateway.answer(new AnswerLost())
  await arrive()
  const squad: NightSquad = exampleSquad()
  server = { ...server, squad: { ...squad, players: squad.players.toReversed() } }
  submitAfter(5, FATIGUE)
  await arrive()

  expect(gateway.sent[1]).toMatchObject({ clientEventId: idOf(101) })
})

test("after the phone slept, the second is counted from the match read again", async () => {
  sleptMs = 40_000
  gateway.loaded = exampleMatch({ serverNow: instant(100), receivedAtMs: deviceMs, receivedAtWallMs: deviceMs + sleptMs })
  submitAfter(0, FATIGUE)
  await arrive()
  expect(gateway.sent).toMatchObject([{ type: "substitution", playedS: 100 }])
})

test("what the engines refuse on the device is told as the server would", () => {
  submitAfter(0, { ...FATIGUE, inPlayerId: KIM })
  const [{ error }] = onFailure.mock.calls[0] as [{ error: CommandRefused }]
  expect(error).toMatchObject({ code: "second_goalkeeper" })
})
