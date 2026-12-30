import type { MatchPause } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { buildMatchView } from "./build-match-view"
import { idIn } from "./command-ids"
import { createMatchCommands, REPEATED_TAP_MS, type MatchCommands } from "./create-match-commands"
import type { MatchIntent } from "./command-of"
import { AnswerLost, CommandRefused, GatewayUnavailable, SignInRequired, type GatewayCommand, type ReceivedMatch } from "./match-gateway"
import { newestMatch } from "./newest-match"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"
import { FakeGateway } from "./testing/fake-gateway"

const { ANA, BIA, CAIO } = PLAYERS

let deviceMs: number
/** How long the clock that can stop was stopped. */
let sleptMs: number
let server: { match: ReceivedMatch; assistsEnabled: boolean | undefined }
let gateway: FakeGateway
let commands: MatchCommands
const onFailure = vi.fn()
const onForgotten = vi.fn()

beforeEach(() => {
  let created = 0
  deviceMs = 60_000
  sleptMs = 0
  server = { match: exampleMatch(), assistsEnabled: true }
  gateway = new FakeGateway(server.match)
  commands = createMatchCommands({
    gateway,
    now: () => ({ ms: deviceMs, wallMs: deviceMs + sleptMs }),
    newId: () => idOf((created += 1) + 100),
    readServer: () => server,
    storeMatch: async (match) => {
      server = { ...server, match: newestMatch(server.match, match) }
    },
    onFailure,
    onForgotten,
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })
const pauseOf = (number: number, from: number, to?: number): MatchPause => ({
  clientEventId: idOf(number),
  pausedAt: instant(from),
  resumedAt: to === undefined ? null : instant(to),
})
const shown = () => buildMatchView(server, commands.getSnapshot().pending)
const errors = () => commands.getSnapshot().failures.map(({ error }) => error)
const arrive = () => new Promise((resolve) => setTimeout(resolve))

function submit(intent: MatchIntent) {
  const submission = commands.submit(intent)
  if (submission.status !== "sent") throw new Error(`it was ${submission.status}`)
  return submission
}

function submitLater(intent: MatchIntent) {
  deviceMs += REPEATED_TAP_MS + 1
  return submit(intent).command
}

/** What the server has once it took the command, `elapsed` seconds after the start. */
function matchWith(command: GatewayCommand, elapsed: number): ReceivedMatch {
  const match = buildMatchView(server, [{ command, givenAtMs: Date.parse(instant(elapsed)) }])
  return { ...match, serverNow: instant(elapsed), receivedAtMs: deviceMs, receivedAtWallMs: deviceMs + sleptMs }
}

describe("a command", () => {
  test("shows before the server answers, and stays only once after it", async () => {
    const { command, settled } = submit(goalOf(ANA))
    expect(shown().score).toEqual({ a: 1, b: 0 })
    await arrive()
    expect(gateway.sent).toEqual([
      { type: "goal", playerId: ANA, isPenalty: false, clientEventId: idOf(101), playedS: 60, seenPauses: [] },
    ])
    gateway.accept(matchWith(command, 61))

    expect(await settled).toMatchObject({ isDone: true })
    expect(commands.getSnapshot().pending).toEqual([])
    expect(shown().score).toEqual({ a: 1, b: 0 })
  })

  test("goes after the one before it has its answer, in the order they were given", async () => {
    const first = submit(goalOf(ANA))
    const second = submit(goalOf(CAIO))
    await arrive()
    expect(gateway.sent).toEqual([first.command])
    expect(shown().score).toEqual({ a: 1, b: 1 })
    gateway.accept(matchWith(first.command, 61))
    await arrive()

    expect(gateway.sent).toEqual([first.command, second.command])
    expect(shown().score).toEqual({ a: 1, b: 1 })
  })

  test("takes the second played from the clock of the server, with the one of the device 10 minutes ahead", () => {
    deviceMs = Date.parse(instant(0)) + 600_000
    server = { ...server, match: exampleMatch({ serverNow: instant(30), receivedAtMs: deviceMs }) }
    deviceMs += 15_000

    expect(submit(goalOf(ANA)).command).toMatchObject({ playedS: 45 })
  })

  test("without a match on the screen, does nothing", () => {
    commands = createMatchCommands({
      gateway,
      now: () => ({ ms: 0, wallMs: 0 }),
      newId: () => idOf(1),
      readServer: () => null,
      storeMatch: async () => {},
      onFailure,
      onForgotten,
    })

    expect(commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })
  })
})

describe("RN-064: the second tap on who just scored", () => {
  test("is ignored until 1.8 s, and then it is another goal", () => {
    submit(goalOf(ANA))
    deviceMs += REPEATED_TAP_MS
    expect(commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })
    expect(shown().score).toEqual({ a: 1, b: 0 })

    deviceMs += 1
    submit(goalOf(ANA))
    expect(shown().score).toEqual({ a: 2, b: 0 })
  })

  test.each<[string, MatchIntent, MatchIntent]>([
    ["own goal", { type: "own_goal", playerId: ANA }, { type: "own_goal", playerId: ANA }],
    [
      "penalty, with another result",
      { type: "goal", playerId: ANA, isPenalty: true },
      { type: "missed_penalty", playerId: ANA, result: "saved" },
    ],
  ])("is ignored for the %s too", (_, first, second) => {
    submit(first)
    expect(commands.submit(second)).toEqual({ status: "ignored" })
    deviceMs += REPEATED_TAP_MS + 1
    submit(second)

    expect(shown().events).toHaveLength(2)
  })

  test("does not hold anybody else", () => {
    submit(goalOf(ANA))
    submit(goalOf(BIA))
    submit(goalOf(CAIO))

    expect(shown().score).toEqual({ a: 2, b: 1 })
  })
})

describe("answers out of order", () => {
  test("the one with the newest hour of the server is the one that stays", () => {
    const newer = exampleMatch({ serverNow: instant(90) })
    const older = exampleMatch({ serverNow: instant(80) })

    expect(newestMatch(newer, older)).toBe(newer)
    expect(newestMatch(older, newer)).toBe(newer)
  })
})

describe("a command that did not work", () => {
  const LATE = "Essa partida já acabou."

  test("refused by the server, leaves the screen and says why", async () => {
    const { settled } = submit(goalOf(ANA))
    await arrive()
    gateway.answer({ status: "rejected", code: "match_not_running", message: LATE })

    expect(await settled).toMatchObject({ isDone: false })
    expect(shown().score).toEqual({ a: 0, b: 0 })
    const { failures } = commands.getSnapshot()
    expect(failures).toMatchObject([{ error: { code: "match_not_running", message: LATE } }])
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(failures[0])
  })

  test.each([
    ["the network fails", new GatewayUnavailable()],
    ["the session is over", new SignInRequired()],
  ])("when %s, leaves the screen, is not sent again, and the next one goes on", async (_, error) => {
    const { settled } = submit(goalOf(ANA))
    const next = submit(goalOf(CAIO))
    await arrive()
    gateway.answer(error)
    expect(await settled).toEqual({ isDone: false, error })
    await arrive()

    expect(shown().score).toEqual({ a: 0, b: 1 })
    expect(errors()).toEqual([error])
    expect(gateway.sent).toHaveLength(2)
    expect(gateway.sent[1]).toEqual(next.command)
  })

  test("refused by the engines, is not even sent", async () => {
    server = { ...server, match: exampleMatch({ endedAt: instant(30), serverNow: instant(60) }) }
    expect(commands.submit(goalOf(ANA))).toEqual({ status: "refused" })
    await arrive()

    expect(gateway.sent).toEqual([])
    expect(errors()).toEqual([new CommandRefused("match_not_running")])
  })

  test("takes with it the assist that was waiting for it", async () => {
    submit(goalOf(ANA))
    const assist = submit({ type: "assist", goalEventId: idOf(101), assistPlayerId: BIA })
    expect(shown().events[0]?.relatedPlayerId).toBe(BIA)
    await arrive()
    gateway.answer(new GatewayUnavailable())

    expect(await assist.settled).toMatchObject({ isDone: false })
    expect(gateway.sent).toHaveLength(1)
    expect(commands.getSnapshot().pending).toEqual([])
  })

  test("asked again, has the same identity until the server shows it", async () => {
    const retry = async (error: Error | null) => {
      deviceMs += REPEATED_TAP_MS + 1
      const { command, settled } = submit(goalOf(ANA))
      await arrive()
      if (error) gateway.answer(error)
      else gateway.accept(matchWith(command, 70))
      await settled
      return command
    }
    const lost = await retry(new GatewayUnavailable())
    const repeated = await retry(null)
    const another = await retry(null)

    expect(repeated).toMatchObject({ clientEventId: idOf(101) })
    expect(lost).toMatchObject({ clientEventId: idOf(101) })
    expect(another).not.toMatchObject({ clientEventId: idOf(101) })
  })

  const lose = async (intent: MatchIntent) => {
    deviceMs += REPEATED_TAP_MS + 1
    const { command, settled } = submit(intent)
    await arrive()
    gateway.answer(new GatewayUnavailable())
    await settled
    return command
  }

  test("stays with the next ones until each is asked again or forgotten", async () => {
    await lose(goalOf(ANA))
    await lose(goalOf(CAIO))
    await lose(goalOf(BIA))
    const scorers = () => commands.getSnapshot().failures.map(({ intent }) => "playerId" in intent && intent.playerId)
    expect(scorers()).toEqual([ANA, CAIO, BIA])

    const [first, second] = commands.getSnapshot().failures
    commands.forget(second!)
    deviceMs += REPEATED_TAP_MS + 1
    submit(goalOf(ANA))
    expect(scorers()).toEqual([BIA])
    expect(onForgotten.mock.calls).toEqual([[second], [first]])
  })

  test("two of the same player keep both identities", async () => {
    const lost = [await lose(goalOf(ANA)), submitLater(goalOf(ANA))]
    expect(lost[1]).toMatchObject({ clientEventId: idOf(101) })
    const other = submitLater(goalOf(ANA))
    await arrive()
    gateway.answer(new GatewayUnavailable())
    await arrive()
    gateway.answer(new GatewayUnavailable())
    await arrive()

    expect([submitLater(goalOf(ANA)), submitLater(goalOf(ANA))].map(idIn)).toEqual([idOf(101), idIn(other)])
  })

  test("with the end of the match waiting for it, tells both, and only the one that was sent may be written", async () => {
    submit(goalOf(ANA))
    submit({ type: "finish" })
    await arrive()
    gateway.answer(new AnswerLost())
    await arrive()

    expect(onFailure.mock.calls.map(([{ command, mayBeWritten }]) => [command.type, mayBeWritten])).toEqual([
      ["goal", true],
      ["finish", false],
    ])
  })

  test("written after all, does not lend its identity to the next one", async () => {
    const { command, settled } = submit(goalOf(ANA))
    await arrive()
    gateway.answer(new GatewayUnavailable())
    await settled
    server = { ...server, match: matchWith(command, 61) }
    deviceMs += REPEATED_TAP_MS + 1
    submit(goalOf(ANA))

    expect(shown().score).toEqual({ a: 2, b: 0 })
  })
})

describe("after the phone slept", () => {
  const awake = () => exampleMatch({ serverNow: instant(300), receivedAtMs: deviceMs, receivedAtWallMs: deviceMs + sleptMs })

  test.each<MatchIntent>([
    goalOf(ANA),
    { type: "own_goal", playerId: ANA },
    { type: "missed_penalty", playerId: ANA, result: "saved" },
  ])("%o has the second of the tap by the clock of the server", async (intent) => {
    sleptMs = 240_000
    gateway.loaded = awake()
    submit(intent)
    deviceMs += 5_000
    await arrive()

    expect(gateway.sent).toEqual([{ ...intent, clientEventId: idOf(101), playedS: 300, seenPauses: [] }])
  })

  test("the goal goes with the pauses of the match that gives its second, and not with the ones of the screen", async () => {
    sleptMs = 240_000
    gateway.loaded = { ...awake(), pauses: [pauseOf(7, 100, 220)] }
    submit(goalOf(ANA))
    await arrive()

    expect(gateway.sent).toMatchObject([{ playedS: 180, seenPauses: [idOf(7)] }])
    expect(matchWith(gateway.sent[0]!, 301).events).toMatchObject([{ minuteS: 180 }])
  })

  test("without a way to read the match, the goal fails instead of going with the wrong second", async () => {
    sleptMs = 240_000
    gateway.loaded = new GatewayUnavailable()

    expect(await submit(goalOf(ANA)).settled).toMatchObject({ isDone: false })
    expect(gateway.sent).toEqual([])
  })

  test("awake all along, the goal does not read the match", async () => {
    const load = vi.spyOn(gateway, "load")
    submit(goalOf(ANA))
    await arrive()

    expect(load).not.toHaveBeenCalled()
    expect(gateway.sent).toHaveLength(1)
  })
})

test("before the rules of the session are known, only the clock and the end can be asked", () => {
  server = { ...server, assistsEnabled: undefined }
  expect(commands.submit(goalOf(ANA))).toEqual({ status: "ignored" })

  submit({ type: "pause" })
  submit({ type: "finish" })
})

describe("the second of an event and the pauses that the device knew", () => {
  const minuteS = (match: ReceivedMatch) => match.events.map((event) => event.minuteS)

  /** The match that another device paused, once this one gets to know it. */
  const receive = (pauses: MatchPause[], elapsed: number) => {
    server = {
      ...server,
      match: exampleMatch({ pauses, serverNow: instant(elapsed), receivedAtMs: deviceMs, receivedAtWallMs: deviceMs }),
    }
  }

  test.each<MatchIntent>([
    goalOf(ANA),
    { type: "own_goal", playerId: ANA },
    { type: "missed_penalty", playerId: ANA, result: "saved" },
  ])("%o goes with every pause of the match on the screen, also the ones that are over", (intent) => {
    receive([pauseOf(7, 10, 20), pauseOf(8, 50)], 60)

    expect(submit(intent).command).toMatchObject({ playedS: 40, seenPauses: [idOf(7), idOf(8)] })
  })

  test.each([
    ["still open", pauseOf(7, 40), 70, 40],
    ["already over, tapped during it", pauseOf(7, 40, 100), 110, 40],
    ["already over, tapped after it", pauseOf(7, 40, 55), 70, 45],
  ])("a goal on its way moves to its real second when a pause arrives, %s", async (_, pause, elapsed, expected) => {
    const { command } = submit(goalOf(ANA))
    await arrive()
    expect(command).toMatchObject({ playedS: 60, seenPauses: [] })
    expect(minuteS(shown())).toEqual([60])

    deviceMs = elapsed * 1000
    receive([pause], elapsed)
    expect(minuteS(shown())).toEqual([expected])

    gateway.accept(matchWith(command, elapsed + 1))
    await arrive()
    expect(commands.getSnapshot().pending).toEqual([])
    expect(minuteS(shown())).toEqual([expected])
  })

  test("a goal after the pause of this device, still without an answer, stays where the time stopped", async () => {
    gateway.loaded = server.match
    submit({ type: "pause" })
    deviceMs += 30_000
    const { command } = submit(goalOf(ANA))
    expect(command).toMatchObject({ playedS: 60, seenPauses: [idOf(101)] })
    expect(minuteS(shown())).toEqual([60])

    await arrive()
    gateway.accept(matchWith(gateway.sent[0]!, 91))
    await arrive()
    expect(gateway.sent[1]).toEqual(command)
    expect(minuteS(matchWith(command, 92))).toEqual([60])
  })

  test("the pause of this device that lost to an earlier one leaves the goal in the second of that one", async () => {
    submit({ type: "pause" })
    deviceMs += 30_000
    const { command } = submit(goalOf(ANA))
    gateway.loaded = exampleMatch({ pauses: [pauseOf(7, 40)], serverNow: instant(90), receivedAtMs: deviceMs })
    await arrive()

    expect(gateway.sent).toEqual([command])
    expect(minuteS(shown())).toEqual([40])
    expect(minuteS(matchWith(command, 91))).toEqual([40])
  })

  test("asked again after the network failed, both come from the match of the new tap", async () => {
    const { settled } = submit(goalOf(ANA))
    await arrive()
    gateway.answer(new AnswerLost())
    await settled
    deviceMs = 90_000
    receive([pauseOf(7, 40)], 90)
    const { command } = submit(goalOf(ANA))

    expect(command).toMatchObject({ clientEventId: idOf(101), playedS: 40, seenPauses: [idOf(7)] })
  })
})

describe("RN-072: pausing and resuming", () => {
  test("counts from the match of the server, which is read again because the phone may have slept", async () => {
    submit({ type: "pause" })
    gateway.loaded = exampleMatch({ serverNow: instant(300), receivedAtMs: deviceMs })
    await arrive()

    expect(gateway.sent).toEqual([{ type: "pause", clientEventId: idOf(101), playedS: 300 }])
  })

  test("resumes the pause of another device, with how long it took", async () => {
    const paused = { pauses: [{ clientEventId: idOf(7), pausedAt: instant(20), resumedAt: null }] }
    server = { ...server, match: exampleMatch(paused) }
    gateway.loaded = exampleMatch({ ...paused, serverNow: instant(95), receivedAtMs: deviceMs })
    submit({ type: "resume" })
    await arrive()

    expect(gateway.sent).toEqual([{ type: "resume", clientEventId: idOf(7), playedS: 20, pausedForS: 75 }])
  })

  test("does not send what another device already did, and shows it", async () => {
    const pauses = [{ clientEventId: idOf(7), pausedAt: instant(20), resumedAt: null }]
    gateway.loaded = exampleMatch({ pauses, serverNow: instant(60), receivedAtMs: deviceMs })
    expect(await submit({ type: "pause" }).settled).toMatchObject({ isDone: true })

    expect(gateway.sent).toEqual([])
    expect(shown().pauses).toEqual(pauses)
  })

  test.each([120, 250])("a second tap %i ms later does not undo the first, even with its answer already here", async (gapMs) => {
    const tapTwice = async (first: "pause" | "resume", second: "pause" | "resume") => {
      const { settled } = submit({ type: first })
      await arrive()
      gateway.accept(matchWith(gateway.sent.at(-1)!, 60))
      await settled
      gateway.loaded = server.match
      deviceMs += gapMs
      expect(commands.submit({ type: second })).toEqual({ status: "ignored" })
      deviceMs += 500
    }
    await tapTwice("pause", "resume")
    await tapTwice("resume", "pause")

    expect(gateway.sent.map(({ type }) => type)).toEqual(["pause", "resume"])
  })

  test("one at a time, so that a double tap does not undo itself", async () => {
    const { settled } = submit({ type: "pause" })
    expect(commands.submit({ type: "pause" })).toEqual({ status: "ignored" })
    expect(commands.submit({ type: "resume" })).toEqual({ status: "ignored" })
    await arrive()
    gateway.accept(matchWith(gateway.sent[0]!, 60))
    await settled

    expect(commands.submit({ type: "pause" })).toEqual({ status: "ignored" })
    deviceMs += 501
    submit({ type: "resume" })
    expect(shown().pauses[0]?.resumedAt).toBe(instant(60))
  })

  test("without the match, fails", async () => {
    gateway.loaded = null
    const { settled } = submit({ type: "pause" })

    expect(await settled).toMatchObject({ isDone: false, error: { code: "not_found" } })
  })
})

describe("the end of the match", () => {
  test("waits for what was given before it, and changes nothing until the server answers", async () => {
    const goal = submit(goalOf(ANA))
    const { settled } = submit({ type: "finish" })
    expect(shown().status).toBe("in_progress")
    await arrive()
    gateway.accept(matchWith(goal.command, 61))
    await arrive()
    expect(gateway.sent[1]).toEqual({ type: "finish" })
    const finished = exampleMatch({ status: "finished", endedAt: instant(62), serverNow: instant(62) })
    gateway.accept(finished)

    expect(await settled).toEqual({ isDone: true, match: finished })
    expect(shown().status).toBe("finished")
  })

  test("is not asked with a score that the server did not take", async () => {
    submit(goalOf(ANA))
    const { settled } = submit({ type: "finish" })
    await arrive()
    const error = new GatewayUnavailable()
    gateway.answer(error)

    expect(await settled).toEqual({ isDone: false, error })
    expect(gateway.sent).toHaveLength(1)
  })

  test("refused, is told only to who asked", async () => {
    const { settled } = submit({ type: "finish" })
    await arrive()
    gateway.answer({ status: "rejected", code: "only_admin_before_time", message: "Só o admin pode encerrar antes." })

    expect(await settled).toMatchObject({ isDone: false, error: { code: "only_admin_before_time" } })
    expect(commands.getSnapshot().failures).toEqual([])
  })
})

test("tells who listens, until they stop", () => {
  const onChange = vi.fn()
  const stop = commands.subscribe(onChange)
  submit(goalOf(ANA))
  expect(onChange).toHaveBeenCalledOnce()
  stop()
  submit(goalOf(CAIO))

  expect(onChange).toHaveBeenCalledOnce()
})
