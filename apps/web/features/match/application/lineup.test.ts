import { beforeEach, describe, expect, test } from "vitest"
import type { LineupIntent, MatchIntent } from "./command-of"
import { REPEATED_TAP_MS } from "./create-match-commands"
import { matchAt } from "./on-field"
import { squadOf } from "../../lineup/squad"
import { exampleMatch, idOf, PLAYERS } from "./testing/example"
import { arrive, Device, momentOf } from "./testing/device"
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

let device: Device

beforeEach(async () => {
  device = new Device({ server: { squad: exampleSquad() } })
  await arrive()
})

const idsOf = (side: "a" | "b") => device.shown.teams[side].players.map(({ id }) => id)

function submitAfter(seconds: number, intent: MatchIntent) {
  device.ms += seconds * 1000
  return device.commands.submit(intent)
}

describe("somebody who comes in", () => {
  test("is on the screen at once, in the place of who left, and can score", () => {
    submitAfter(0, FATIGUE)
    expect(idsOf("a")).toEqual([KEEPER_A, ANA, GIL])
    expect(device.shown.people.map(({ id }) => id)).toContain(GIL)

    expect(submitAfter(5, { type: "goal", playerId: GIL, isPenalty: false }).status).toBe("sent")
    expect(device.shown.score).toEqual({ a: 1, b: 0 })
    expect(submitAfter(5, { type: "goal", playerId: BIA, isPenalty: false }).status).toBe("refused")
  })

  test("goes to the server with the second of the tap, and with nobody but the two of them", async () => {
    submitAfter(0, FATIGUE)
    await arrive()

    const { players, ...rules } = exampleSquad()
    const onlyThem = { ...rules, players: players.filter(({ id }) => id === BIA || id === GIL) }
    const squad = squadOf(onlyThem, { reservedGoalkeeperIds: [] })
    expect(device.gateway.sent).toEqual([{ ...FATIGUE, clientEventId: idOf(101), playedS: 60, seenPauses: [], squad }])
  })

  test("leaves the screen when it is undone, and who left is back", () => {
    submitAfter(0, FATIGUE)
    submitAfter(1, { type: "undo", targetId: idOf(101) })
    expect(idsOf("a")).toEqual([KEEPER_A, ANA, BIA])
  })

  test("with the player who scored before still in that second", () => {
    submitAfter(0, { type: "goal", playerId: BIA, isPenalty: false })
    submitAfter(10, FATIGUE)
    const idsAt = (minuteS: number | null) => matchAt(device.shown, minuteS, momentOf(device.ms + 60_000)).teams.a.players.map(({ id }) => id)

    expect(idsAt(60)).toEqual([KEEPER_A, ANA, BIA])
    expect(idsAt(100)).toEqual([KEEPER_A, ANA, GIL])
    expect(idsAt(null)).toEqual([KEEPER_A, ANA, BIA, GIL])
  })
})

test("taken by the server without the match that has it, neither waits, nor goes again, nor leaves the screen", async () => {
  const { settled, command } = device.submit(FATIGUE)
  await arrive()
  device.gateway.answer({ status: "accepted", match: null })
  expect(await settled).toEqual({ isDone: true, match: null })
  await arrive()
  expect(device.queue.pending).toEqual([])
  expect(idsOf("a")).toEqual([KEEPER_A, ANA, GIL])

  expect(submitAfter(5, { type: "finish" }).status).toBe("sent")
  await arrive()
  expect(device.gateway.sent).toEqual([command, { type: "finish" }])
  device.gateway.accept(device.matchWith({ type: "finish" }, 70, device.shown))
  await arrive()
  expect(idsOf("a")).toEqual([KEEPER_A, ANA, GIL])
  expect(device.commands.getPending()).toEqual([])
})

test("each time that somebody comes back or leaves again can be undone, and done again", async () => {
  /** Who is in the place of Bia once the server recorded it. */
  async function placeAfter(intent: MatchIntent) {
    expect(submitAfter(10, intent).status).toBe("sent")
    await arrive()
    device.gateway.accept(device.shown)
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
    const { participations, undoableEventId } = device.shown
    expect(await placeAfter({ type: "undo", targetId: undoableEventId! })).toBe(from)
    expect(await placeAfter(step)).toBe(to)
    expect(device.shown.participations).toHaveLength(participations.length)
  }
  expect(device.shown.events).toHaveLength(steps.length)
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
    device.gateway.accept({ ...device.shown, undoableEventId: hurtId })
    await arrive()
  }

  /** Bia got hurt, and another operator sent Ana from the goal to the line. */
  beforeEach(async () => {
    const { a, b } = exampleMatch().teams
    const teams = { a: { ...a, players: playersOf([ANA, BIA, GIL], ANA) }, b }
    device.server = { ...device.server, match: exampleMatch({ teams }) }
    await record({ type: "injury", outPlayerId: BIA })
    const slot = { side: "a" } as const
    await record({ type: "goalkeeper_change", slot, outPlayerId: ANA, inPlayerId: KIM, replacementPlayerId: ANA })
    expect(idsOf("a")).toEqual([KIM, ANA, GIL])
  })

  test("is refused at once, and not sent", () => {
    expect(submitAfter(10, { type: "undo", targetId: hurtId })).toMatchObject({ status: "refused" })
    expect(device.told.failures).toMatchObject([{ error: { code: "place_taken" } }])
  })

  test("is taken back when only the server knows how many fit in the line", async () => {
    device.server = { ...device.server, squad: undefined }
    submitAfter(10, { type: "undo", targetId: hurtId })
    expect(idsOf("a")).toContain(BIA)
    await arrive()
    device.gateway.answer({ status: "rejected", code: "place_taken", message: "A vaga já foi ocupada." })
    await arrive()

    expect(idsOf("a")).toEqual([KIM, ANA, GIL])
    expect(device.shown.events).toHaveLength(2)
    expect(device.told.rejections).toMatchObject([{ commands: [{ command: { type: "undo" } }], error: { code: "place_taken" } }])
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
  expect(device.shown.teams.a.players[0]?.role).toBe("goalkeeper")
})

test("nothing is sent before it is known who can come in", () => {
  device.server = { ...device.server, squad: undefined }
  expect(submitAfter(0, FATIGUE)).toEqual({ status: "ignored" })
})

test("the second tap is ignored, and never told as a refusal", () => {
  submitAfter(0, FATIGUE)
  device.ms += REPEATED_TAP_MS
  expect(device.commands.submit(FATIGUE)).toEqual({ status: "ignored" })
  expect(device.told.failures).toEqual([])
})

test("what the engines refuse on the device is told as the server would", () => {
  submitAfter(0, { ...FATIGUE, inPlayerId: KIM })
  expect(device.told.failures).toMatchObject([{ error: { code: "second_goalkeeper" } }])
})
