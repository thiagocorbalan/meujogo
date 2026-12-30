import { MAX_PAUSES, matchSchema, type Match } from "@meujogo/shared"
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
const gateway = createHttpMatchGateway({ path: PATH, receive, confirmSender })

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
    expect(result).toEqual({ status: "accepted", match: { ...match, ...received } })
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

  test("sends nothing that another account would sign", async () => {
    confirmSender.mockRejectedValue(new SignInRequired())

    await expect(gateway.send(FINISH)).rejects.toBeInstanceOf(SignInRequired)
    expect(fetchStub).not.toHaveBeenCalled()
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
    ["when it was not even sent", () => confirmSender.mockRejectedValue(new GatewayUnavailable()), false],
  ])("%s", async (_, prepare, expected) => {
    prepare()
    const error: unknown = await gateway.send(FINISH).catch((reason: unknown) => reason)

    expect(error).toBeInstanceOf(GatewayUnavailable)
    expect(error instanceof AnswerLost).toBe(expected)
  })
})
