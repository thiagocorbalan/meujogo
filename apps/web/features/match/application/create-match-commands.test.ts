import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { buildMatchView } from "./build-match-view"
import { createMatchCommands, REPEATED_TAP_MS, type MatchCommands } from "./create-match-commands"
import type { MatchIntent } from "./command-of"
import { CommandRefused, GatewayUnavailable, SignInRequired, type GatewayCommand, type ReceivedMatch } from "./match-gateway"
import { newestMatch } from "./newest-match"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"
import { FakeGateway } from "./testing/fake-gateway"

const { ANA, BIA, CAIO } = PLAYERS

let deviceMs: number
let server: { match: ReceivedMatch; assistsEnabled: boolean }
let gateway: FakeGateway
let commands: MatchCommands
const onFailure = vi.fn()

beforeEach(() => {
  let created = 0
  deviceMs = 60_000
  server = { match: exampleMatch(), assistsEnabled: true }
  gateway = new FakeGateway(server.match)
  commands = createMatchCommands({
    gateway,
    now: () => deviceMs,
    newId: () => idOf((created += 1) + 100),
    readServer: () => server,
    storeMatch: async (match) => {
      server = { ...server, match: newestMatch(server.match, match) }
    },
    onFailure,
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

const goalOf = (playerId: string): MatchIntent => ({ type: "goal", playerId, isPenalty: false })
const shown = () => buildMatchView(server, commands.getSnapshot().pending)
const arrive = () => new Promise((resolve) => setTimeout(resolve))

function submit(intent: MatchIntent) {
  const submission = commands.submit(intent)
  if (submission.status !== "sent") throw new Error(`it was ${submission.status}`)
  return submission
}

/** What the server has once it took the command, `elapsed` seconds after the start. */
function matchWith(command: GatewayCommand, elapsed: number): ReceivedMatch {
  const match = buildMatchView(server, [{ command, givenAtMs: Date.parse(instant(elapsed)) }])
  return { ...match, serverNow: instant(elapsed), receivedAtMs: deviceMs }
}

describe("a command", () => {
  test("shows before the server answers, and stays only once after it", async () => {
    const { command, settled } = submit(goalOf(ANA))
    expect(shown().score).toEqual({ a: 1, b: 0 })
    await arrive()
    expect(gateway.sent).toEqual([
      { type: "goal", playerId: ANA, isPenalty: false, clientEventId: idOf(101), playedS: 60 },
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
      now: () => 0,
      newId: () => idOf(1),
      readServer: () => null,
      storeMatch: async () => {},
      onFailure,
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
    const { failure } = commands.getSnapshot()
    expect(failure).toMatchObject({ error: { code: "match_not_running", message: LATE } })
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(failure?.error)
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
    expect(commands.getSnapshot().failure?.error).toBe(error)
    expect(gateway.sent).toHaveLength(2)
    expect(gateway.sent[1]).toEqual(next.command)
  })

  test("refused by the engines, is not even sent", async () => {
    server = { ...server, match: exampleMatch({ endedAt: instant(30), serverNow: instant(60) }) }
    expect(commands.submit(goalOf(ANA))).toEqual({ status: "refused" })
    await arrive()

    expect(gateway.sent).toEqual([])
    expect(commands.getSnapshot().failure?.error).toEqual(new CommandRefused("match_not_running"))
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

  test("one at a time, so that a double tap does not undo itself", async () => {
    const { settled } = submit({ type: "pause" })
    expect(commands.submit({ type: "pause" })).toEqual({ status: "ignored" })
    expect(commands.submit({ type: "resume" })).toEqual({ status: "ignored" })
    await arrive()
    gateway.accept(matchWith(gateway.sent[0]!, 60))
    await settled

    expect(commands.submit({ type: "pause" })).toEqual({ status: "ignored" })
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
    expect(commands.getSnapshot().failure).toBeNull()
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
