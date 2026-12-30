import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { buildMatchView, isInMatch } from "./build-match-view"
import { createMatchCommands, REPEATED_TAP_MS, type MatchCommands } from "./create-match-commands"
import type { MatchIntent } from "./command-of"
import { AnswerLost, GatewayUnavailable, SignInRequired, type GatewayCommand, type ReceivedMatch } from "./match-gateway"
import { newestMatch } from "./newest-match"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"
import { FakeGateway } from "./testing/fake-gateway"

const { ANA, BIA, CAIO } = PLAYERS
const GOAL: MatchIntent = { type: "goal", playerId: ANA, isPenalty: false }
const FIRST_ID = idOf(101)
const undoOf = (targetId: string): MatchIntent => ({ type: "undo", targetId })
const UNDO = undoOf(FIRST_ID)

let deviceMs: number
let elapsed: number
let server: { match: ReceivedMatch; assistsEnabled: boolean }
let gateway: FakeGateway
let commands: MatchCommands
const onFailure = vi.fn()

beforeEach(() => {
  let created = 100
  deviceMs = 60_000
  elapsed = 60
  server = { match: exampleMatch(), assistsEnabled: true }
  gateway = new FakeGateway(server.match)
  commands = createMatchCommands({
    gateway,
    now: () => ({ ms: deviceMs, wallMs: deviceMs }),
    newId: () => idOf((created += 1)),
    readServer: () => server,
    storeMatch: async (match) => read(match),
    onFailure,
    onForgotten: () => {},
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

function read(match: ReceivedMatch): void {
  server = { ...server, match: newestMatch(server.match, match) }
}
const shown = () => buildMatchView(server, commands.getSnapshot().pending)
const arrive = () => new Promise((resolve) => setTimeout(resolve))

function submit(intent: MatchIntent) {
  const submission = commands.submit(intent)
  if (submission.status !== "sent") throw new Error(`it was ${submission.status}`)
  return submission
}

/** The match once the server took the command. */
function after(command: GatewayCommand, match = server.match): ReceivedMatch {
  elapsed += 1
  const changed = buildMatchView({ ...server, match }, [{ command, givenAtMs: Date.parse(instant(elapsed)) }])
  return { ...changed, serverNow: instant(elapsed), receivedAtMs: deviceMs }
}

async function acceptNext(): Promise<void> {
  await arrive()
  gateway.accept(after(gateway.sent.at(-1)!))
  await arrive()
}

describe("undoing", () => {
  test("a goal that was not answered yet goes after it, and the goal does not come back", async () => {
    submit(GOAL)
    submit(UNDO)
    expect(shown()).toMatchObject({ score: { a: 0, b: 0 }, events: [], undoableEventId: null })
    await arrive()
    expect(gateway.sent).toHaveLength(1)
    await acceptNext()
    expect(gateway.sent[1]).toEqual({ type: "undo", targetId: FIRST_ID })
    expect(shown().events).toEqual([])
    await acceptNext()

    expect(commands.getSnapshot().pending).toEqual([])
    expect(server.match).toMatchObject({ score: { a: 0, b: 0 }, events: [], voidedEventIds: [FIRST_ID] })
  })

  test("takes the assist that was still waiting along, and all of them go in order", async () => {
    submit(GOAL)
    submit({ type: "assist", goalEventId: FIRST_ID, assistPlayerId: BIA })
    submit(UNDO)
    expect(shown().events).toEqual([])
    await acceptNext()
    await acceptNext()
    await acceptNext()

    expect(gateway.sent.map(({ type }) => type)).toEqual(["goal", "assist", "undo"])
    expect(shown().events).toEqual([])
    expect(onFailure).not.toHaveBeenCalled()
  })

  test("falls with the goal that was refused, without a second failure", async () => {
    submit(GOAL)
    const { settled } = submit(UNDO)
    await arrive()
    gateway.answer({ status: "rejected", code: "match_not_running", message: "Essa partida já acabou." })

    expect(await settled).toMatchObject({ isDone: false })
    expect(gateway.sent).toHaveLength(1)
    expect(onFailure).toHaveBeenCalledOnce()
    expect(onFailure.mock.calls[0]).toMatchObject([{ command: { type: "goal" } }])
  })

  test("twice undoes only one, even with another of the same person before it", async () => {
    submit({ type: "own_goal", playerId: CAIO })
    await acceptNext()
    submit(GOAL)
    const undo = undoOf(idOf(102))
    submit(undo)

    expect(commands.submit(undo)).toEqual({ status: "ignored" })
    expect(shown().score).toEqual({ a: 1, b: 0 })
  })

  test("an event that is not the last one any more is refused, and nothing is sent", async () => {
    submit(GOAL)
    submit({ type: "own_goal", playerId: CAIO })

    expect(commands.submit(UNDO)).toEqual({ status: "refused" })
    expect(onFailure.mock.calls).toMatchObject([[{ error: { code: "not_last_event" } }]])
  })

  test("with the answer lost, is known to have worked once the match is read, and no other goes with it", async () => {
    submit({ type: "own_goal", playerId: CAIO })
    await acceptNext()
    submit(GOAL)
    await acceptNext()
    const { command, settled } = submit(undoOf(idOf(102)))
    await arrive()
    gateway.answer(new AnswerLost())
    await settled
    const [failure] = commands.getSnapshot().failures
    expect(isInMatch(server, failure!)).toBe(false)
    read(after(command))

    expect(isInMatch(server, failure!)).toBe(true)
    expect(shown().events.map(({ id }) => id)).toEqual([idOf(101)])
    expect(commands.submit(undoOf(idOf(102)))).toEqual({ status: "ignored" })
  })

  test("what the admin voided meanwhile stays out, before and after the refusal", async () => {
    submit(GOAL)
    await acceptNext()
    submit(UNDO)
    read(after({ type: "undo", targetId: FIRST_ID }))
    expect(shown().events).toEqual([])
    await arrive()
    gateway.answer({ status: "rejected", code: "not_last_event", message: "Esse não é mais o seu último lance." })
    await arrive()

    expect(shown().events).toEqual([])
    expect(onFailure).toHaveBeenCalledOnce()
  })
})

describe("undoing a goal whose answer got lost", () => {
  const NOT_FOUND = { status: "rejected", code: "not_found", message: "Não encontramos." } as const

  async function undoLostGoal() {
    const { command } = submit(GOAL)
    const { settled } = submit(UNDO)
    await arrive()
    gateway.answer(new AnswerLost())
    await arrive()
    expect(gateway.sent[1]).toEqual({ type: "undo", targetId: FIRST_ID })
    return { recorded: after(command), settled }
  }

  test("takes it out of the server that recorded it, with nothing to tell", async () => {
    const { recorded, settled } = await undoLostGoal()
    read(recorded)
    expect(shown().events).toEqual([])
    await acceptNext()

    expect(await settled).toMatchObject({ isDone: true })
    expect(server.match).toMatchObject({ events: [], voidedEventIds: [FIRST_ID] })
    expect(onFailure).not.toHaveBeenCalled()
  })

  test("is done when the server never recorded it", async () => {
    const { settled } = await undoLostGoal()
    gateway.answer(NOT_FOUND)

    expect(await settled).toMatchObject({ isDone: true })
    expect(commands.getSnapshot()).toEqual({ pending: [], failures: [] })
    expect(onFailure).not.toHaveBeenCalled()
  })

  test.each([
    ["the match is gone", () => null],
    ["the goal got there after it", (recorded: ReceivedMatch) => recorded],
  ])("is told as a failure when %s", async (_, loaded) => {
    const { recorded, settled } = await undoLostGoal()
    gateway.loaded = loaded(recorded)
    gateway.answer(NOT_FOUND)

    expect(await settled).toMatchObject({ isDone: false })
    expect(onFailure.mock.calls).toMatchObject([[{ command: { type: "undo" }, error: { code: "not_found" } }]])
  })
})

describe("nothing goes, or comes back, without a word", () => {
  const giveGoalWithAssist = async () => {
    const { command } = submit(GOAL)
    submit({ type: "assist", goalEventId: FIRST_ID, assistPlayerId: BIA })
    await arrive()
    gateway.answer(new AnswerLost())
    await arrive()
    return after(command)
  }
  const told = () => onFailure.mock.calls.map(([{ command }]) => command.type)

  test("the undo that failed after the lost goal is told until the match shows it voided", async () => {
    const { command } = submit(GOAL)
    submit(UNDO)
    await arrive()
    gateway.answer(new AnswerLost())
    await arrive()
    gateway.answer(new GatewayUnavailable())
    await arrive()
    const [failure] = commands.getSnapshot().failures
    expect(failure).toMatchObject({ command: UNDO })

    expect(isInMatch(server, failure!)).toBe(false)
    read(after(command))
    expect(isInMatch(server, failure!)).toBe(false)
    read(after({ type: "undo", targetId: FIRST_ID }))
    expect(isInMatch(server, failure!)).toBe(true)
  })

  test.each([
    ["still on its way", []],
    ["also without an answer", [new AnswerLost()]],
  ])("the goal scored again is another one, with the undo of the lost one %s", async (_, undoAnswers) => {
    submit(GOAL)
    submit(UNDO)
    await arrive()
    for (const answer of [new AnswerLost(), ...undoAnswers]) {
      gateway.answer(answer)
      await arrive()
    }
    deviceMs += REPEATED_TAP_MS + 1

    expect(submit(GOAL).command).not.toMatchObject({ clientEventId: FIRST_ID })
  })

  test("the goal scored again right after its undo is not taken for a double tap, unlike the others", () => {
    const other: MatchIntent = { type: "own_goal", playerId: CAIO }
    submit(other)
    submit(GOAL)
    submit(undoOf(idOf(102)))
    submit(GOAL)

    expect(commands.submit(other)).toEqual({ status: "ignored" })
    expect(shown().score).toEqual({ a: 2, b: 0 })
  })

  test("the assist of a lost goal is sent, and stays with it", async () => {
    const recorded = await giveGoalWithAssist()
    read(recorded)
    await acceptNext()

    expect(server.match.events).toMatchObject([{ id: FIRST_ID, relatedPlayerId: BIA }])
    expect(told()).toEqual(["goal"])
  })

  test("the assist of a goal that was never recorded goes without a second failure", async () => {
    await giveGoalWithAssist()
    gateway.answer({ status: "rejected", code: "not_found", message: "Não encontramos." })
    await arrive()

    expect(gateway.sent).toHaveLength(2)
    expect(commands.getSnapshot().pending).toEqual([])
    expect(told()).toEqual(["goal"])
  })

  test("a goal tried again that was already voided is told", async () => {
    const { command } = submit(GOAL)
    await arrive()
    gateway.answer(new AnswerLost())
    await arrive()
    deviceMs += REPEATED_TAP_MS + 1
    const { settled } = submit(GOAL)
    await arrive()
    gateway.accept(after({ type: "undo", targetId: FIRST_ID }, after(command)))

    expect(await settled).toMatchObject({ isDone: false })
    expect(told()).toEqual(["goal", "goal"])
    expect(server.match.voidedEventIds).toEqual([FIRST_ID])
  })
})

describe("undoing a goal that was tried again", () => {
  const LOST = new AnswerLost()
  const UNSENT = new GatewayUnavailable()
  const REFUSED = { status: "rejected", code: "match_not_running", message: "Essa partida já acabou." } as const

  test.each([
    ["when no try after the lost one was sent", [LOST, UNSENT, UNSENT], ["goal", "goal", "goal", "undo"]],
    ["when the last try could not be signed", [LOST, new SignInRequired()], ["goal", "goal", "undo"]],
    ["not when no try was ever sent", [UNSENT, UNSENT], ["goal", "goal"]],
    ["not when the server refused it since then", [LOST, REFUSED, UNSENT], ["goal", "goal", "goal"]],
  ])("is sent, %s", async (_, answers, sent) => {
    for (const [index, answer] of answers.entries()) {
      deviceMs += REPEATED_TAP_MS + 1
      expect(submit(GOAL).command).toMatchObject({ clientEventId: FIRST_ID })
      if (index === answers.length - 1) submit(UNDO)
      await arrive()
      gateway.answer(answer)
      await arrive()
    }

    expect(gateway.sent.map(({ type }) => type)).toEqual(sent)
  })
})

describe("a goal that the server got and then voided", () => {
  test("does not come back while its own answer is on the way", () => {
    const { command } = submit(GOAL)
    const recorded = after(command)
    read(after({ type: "undo", targetId: FIRST_ID }, recorded))

    expect(shown()).toMatchObject({ events: [], score: { a: 0, b: 0 }, undoableEventId: null })
  })

  test("does not lend its identity to the next one", async () => {
    const { command, settled } = submit(GOAL)
    await arrive()
    gateway.answer(new AnswerLost())
    await settled
    read(after({ type: "undo", targetId: FIRST_ID }, after(command)))
    deviceMs += REPEATED_TAP_MS + 1
    submit(GOAL)

    expect(shown().score).toEqual({ a: 1, b: 0 })
  })
})
