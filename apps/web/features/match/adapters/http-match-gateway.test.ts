import { AccountNotConfirmedError } from "../../../lib/account-errors"
import { MAX_PAUSES, matchSchema, type Match, type Session } from "@meujogo/shared"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { AnswerLost, GatewayUnavailable, SignInRequired, type GatewayCommand } from "../application/match-gateway"
import { exampleMatch, idOf, PLAYERS } from "../application/testing/example"
import { createHttpMatchGateway } from "./http-match-gateway"

const PATH = "/groups/racha/sessions/s1/matches/m1"
const match = matchSchema.parse(exampleMatch())
const fetchStub = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
const confirmSender = vi.fn<() => Promise<void>>()
const received = { receivedAtMs: 1234, receivedAtWallMs: 5678 }
const receive = (match: Match) => ({ ...match, ...received })
const gateway = createHttpMatchGateway({ sessionPath: "/groups/racha/sessions/s1", matchId: "m1", receive, sender: { accountId: "u1", confirm: confirmSender } })

beforeEach(() => {
  vi.stubGlobal("fetch", fetchStub)
  confirmSender.mockResolvedValue()
  fetchStub.mockImplementation(async () => Response.json(match))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const FINISH: GatewayCommand = { type: "finish" }
const refuse = (status: number, body: unknown) => fetchStub.mockImplementation(async () => Response.json(body, { status }))
const senderOf = (init?: RequestInit) => new Headers(init?.headers).get("X-Sender-Account")
const failWith = (error: Error) => fetchStub.mockRejectedValue(error)

describe("sending", () => {
  const event = { clientEventId: idOf(5), playedS: 60, seenPauses: [idOf(7)], playerId: PLAYERS.ANA }

  test.each<[GatewayCommand, string, unknown]>([
    [{ ...event, type: "goal", isPenalty: true }, "POST /events", { ...event, type: "goal", isPenalty: true }],
    [{ ...event, type: "own_goal" }, "POST /events", { ...event, type: "own_goal" }],
    [
      { ...event, type: "missed_penalty", result: "saved" },
      "POST /events",
      { ...event, type: "missed_penalty", result: "saved" },
    ],
    [
      { type: "assist", goalEventId: idOf(5), assistPlayerId: PLAYERS.BIA },
      `PUT /events/${idOf(5)}/assist`,
      { assistPlayerId: PLAYERS.BIA },
    ],
    [{ type: "pause", clientEventId: idOf(7), playedS: 90 }, "POST /pause", { clientEventId: idOf(7), playedS: 90 }],
    [
      { type: "resume", clientEventId: idOf(7), playedS: 90, pausedForS: 999_999 },
      "POST /resume",
      { clientEventId: idOf(7), playedS: 90, pausedForS: 86_400 },
    ],
    [{ type: "undo", targetId: idOf(5) }, `DELETE /events/last?clientEventId=${idOf(5)}`, null],
    [FINISH, "POST /finish", null],
  ])("takes %o to its route", async (command, route, body) => {
    const result = await gateway.send(command)
    const [url, init] = fetchStub.mock.calls[0]!

    expect(`${init?.method ?? ""} ${url.split(PATH)[1] ?? ""}`).toBe(route)
    expect(init?.body ? JSON.parse(init.body as string) : null).toEqual(body)
    expect(senderOf(init)).toBe("u1")
    expect(result).toEqual({ status: "accepted", match: { ...match, ...received } })
  })

  test("a session that changed on the way is told as another account, and never as a refusal", async () => {
    refuse(409, { code: "sender_changed", message: "Outra conta entrou." })
    const changed = new SignInRequired(new Error("another account"))
    confirmSender.mockRejectedValueOnce(changed)

    await expect(gateway.send(FINISH)).rejects.toBe(changed)
  })

  test("when the same account is back by then, it was not sent and can be tried again", async () => {
    refuse(409, { code: "sender_changed", message: "Outra conta entrou." })
    const error: unknown = await gateway.send(FINISH).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(GatewayUnavailable)
    expect(error).not.toBeInstanceOf(AnswerLost)
    // And not the refusal, whose words are for who is not that account.
    expect((error as Error).cause).toBeInstanceOf(AccountNotConfirmedError)
  })

  test("leaves out the pause without an answer when the server already has as many as it takes", async () => {
    const answered = Array.from({ length: MAX_PAUSES }, (_, index) => idOf(1000 + index))
    await gateway.send({ ...event, type: "own_goal", seenPauses: [...answered, idOf(7)] })

    expect(JSON.parse(fetchStub.mock.calls[0]![1]?.body as string)).toMatchObject({ seenPauses: answered })
  })

  test("a refusal of the API brings its code and its words", async () => {
    refuse(409, { code: "match_not_running", message: "Essa partida já acabou." })

    expect(await gateway.send(FINISH)).toMatchObject({
      status: "rejected",
      code: "match_not_running",
      message: "Essa partida já acabou.",
      cause: { status: 409 },
    })
  })

  test("asks for nothing before it, because the write itself says whose it is", async () => {
    await gateway.send(FINISH)

    expect(confirmSender).not.toHaveBeenCalled()
    expect(fetchStub).toHaveBeenCalledOnce()
  })

  test("waits longer after each one that ran out of time, and as usual after an answer", async () => {
    vi.useFakeTimers()
    fetchStub.mockImplementation((_, init) => new Promise((__, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason as Error))))
    const limitOf = async () => {
      const startedAt = Date.now()
      const sending = gateway.send(FINISH).catch(() => {})
      await vi.advanceTimersToNextTimerAsync()
      await sending
      return (Date.now() - startedAt) / 1000
    }
    const limits = [await limitOf(), await limitOf(), await limitOf(), await limitOf()]
    fetchStub.mockImplementationOnce(async () => Response.json(match))
    await gateway.send(FINISH)
    vi.clearAllTimers()
    limits.push(await limitOf())
    vi.useRealTimers()

    expect(limits).toEqual([15, 30, 60, 60, 15])
  })
})

describe.each([
  ["reading", () => gateway.load()],
  ["sending", () => gateway.send(FINISH)],
])("when %s gets no answer about the match", (_, ask) => {
  test.each([
    ["without a connection", () => failWith(new TypeError("Failed to fetch"))],
    ["after the time limit", () => failWith(new DOMException("too long", "TimeoutError"))],
    ["with the API busy", () => refuse(503, { code: "session_busy", message: "Tenta de novo." })],
    ["asked too many times", () => refuse(429, { code: "too_many_requests", message: "Calma." })],
    ["at a gateway in the way", () => refuse(502, null)],
    ["when who refuses is not the API", () => refuse(403, null)],
    ["when the answer is not a match", () => refuse(200, { score: "1 x 0" })],
    ["when the answer is cut short", () => fetchStub.mockImplementation(async () => new Response('{"id":'))],
  ])("%s, it is unavailable", async (__, prepare) => {
    prepare()

    await expect(ask()).rejects.toBeInstanceOf(GatewayUnavailable)
  })

  test("with the session over, asks for the sign-in", async () => {
    refuse(401, { code: "unauthenticated", message: "Entre." })

    await expect(ask()).rejects.toBeInstanceOf(SignInRequired)
  })
})

describe("reading", () => {
  test("marks when the match got here, by the clock of the device", async () => {
    expect(await gateway.load()).toEqual({ ...match, ...received })
  })

  test("asks nothing as another account, which can be told that there is no such match", async () => {
    confirmSender.mockRejectedValue(new SignInRequired())

    await expect(gateway.load()).rejects.toBeInstanceOf(SignInRequired)
    expect(fetchStub).not.toHaveBeenCalled()
  })

  test("a match that does not exist is none", async () => {
    refuse(404, { code: "not_found", message: "Não encontramos." })

    expect(await gateway.load()).toBeNull()
  })
})

describe("whether what was sent may have been written", () => {
  test.each([
    ["without a connection", () => failWith(new TypeError("Failed to fetch")), true],
    ["at a gateway in the way", () => refuse(502, null), true],
    ["when the answer is not a match", () => refuse(200, {}), true],
    ["when the API itself says that it could not", () => refuse(503, { code: "session_busy", message: "Tenta de novo." }), false],
    ["when the API breaks", () => refuse(500, { code: "internal_error", message: "Deu ruim." }), true],
    ["when the API is out for another reason", () => refuse(503, { code: "unavailable", message: "Já volta." }), true],
    ["when the API does not take any more for now", () => refuse(429, { code: "too_many_requests", message: "Calma." }), false],
  ])("%s", async (_, prepare, expected) => {
    prepare()
    const error: unknown = await gateway.send(FINISH).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(GatewayUnavailable)
    expect(error instanceof AnswerLost).toBe(expected)
  })
})

const SESSION: Session = {
  id: idOf(80),
  startsAt: "2026-11-10T23:00:00.000Z",
  status: "in_progress",
  plannedMatches: 6,
  venue: { id: idOf(81), name: "Arena", address: null, mapsUrl: null },
  config: {
    fieldPlayersPerTeam: 5,
    maxTeams: 3,
    sessionDurationMin: 75,
    matchDurationMin: 10,
    changeoverEnabled: true,
    changeoverMin: 2,
    goalkeeperMode: "fixed",
    rotationMode: "winner_stays",
    leftoverPolicy: "substitution_only",
    assistsEnabled: false,
    drawMode: "balanced",
    eloKFactor: 32,
  },
  teams: [],
  queue: [],
  setup: null,
  matches: [],
  changeover: null,
  result: null,
}

describe("who changes on the field", () => {
  const squad = { goalkeeperMode: "fixed", reservedGoalkeeperIds: [], players: [] } as const
  const seen = { clientEventId: idOf(5), playedS: 60, seenPauses: [idOf(7)] }
  const outPlayerId = PLAYERS.ANA
  const inPlayerId = idOf(60)

  test.each<[string, GatewayCommand, unknown]>([
    [
      "only for the match",
      { type: "substitution", ...seen, outPlayerId, inPlayerId, reason: "fatigue", isTemporary: true, squad },
      { ...seen, outPlayerId, inPlayerId, reason: "fatigue", type: "temporary" },
    ],
    [
      "for good",
      { type: "substitution", ...seen, outPlayerId, inPlayerId, reason: "none", isTemporary: false, squad },
      { ...seen, outPlayerId, inPlayerId, reason: "none", type: "permanent" },
    ],
    [
      "with an injury and nobody to come in",
      { type: "injury", ...seen, outPlayerId, squad },
      { ...seen, outPlayerId, reason: "injury", type: "permanent" },
    ],
  ])("%s, goes without the squad", async (_, command, body) => {
    await gateway.send(command)
    const [url, init] = fetchStub.mock.calls[0]!

    expect(url.endsWith(`${PATH}/substitutions`)).toBe(true)
    expect(JSON.parse(init?.body as string)).toEqual(body)
    expect(senderOf(init)).toBe("u1")
  })

  const CHANGE: GatewayCommand = {
    ...seen,
    type: "goalkeeper_change",
    slot: { side: "a" },
    outPlayerId: PLAYERS.KEEPER_A,
    inPlayerId: PLAYERS.ANA,
    replacementPlayerId: PLAYERS.KEEPER_A,
    squad,
  }
  const answerSession = () => fetchStub.mockImplementationOnce(async () => Response.json(SESSION))

  test("in the goal, goes to the session and brings the match read after it", async () => {
    answerSession()
    const result = await gateway.send(CHANGE)
    const [[url, init], [read]] = fetchStub.mock.calls as [[string, RequestInit], [string]]

    expect(url.endsWith("/groups/racha/sessions/s1/goalkeeper-changes")).toBe(true)
    expect(senderOf(init)).toBe("u1")
    expect(JSON.parse(init.body as string)).toEqual({
      clientEventId: seen.clientEventId,
      slot: { side: "a" },
      outPlayerId: PLAYERS.KEEPER_A,
      inPlayerId: PLAYERS.ANA,
      replacementPlayerId: PLAYERS.KEEPER_A,
      match: { id: "m1", playedS: 60, seenPauses: [idOf(7)] },
    })
    expect(read.endsWith(PATH)).toBe(true)
    expect(result).toEqual({ status: "accepted", match: { ...match, ...received } })
    expect(confirmSender).toHaveBeenCalledOnce()
  })

  test.each<[string, () => void]>([
    ["cannot be read", () => failWith(new TypeError("offline"))],
    ["is gone", () => refuse(404, { code: "not_found", message: "Não encontramos." })],
    [
      "is no longer of who asked",
      () => void confirmSender.mockRejectedValueOnce(new SignInRequired(new Error("another account"))),
    ],
  ])("is in doubt, and never told as not sent, when after it the match %s", async (_, fail) => {
    fail()
    answerSession()
    const lost = await gateway.send(CHANGE).catch((error: unknown) => error)

    expect(lost).toBeInstanceOf(AnswerLost)
    expect((lost as AnswerLost).cause).not.toBeInstanceOf(SignInRequired)
  })
})
