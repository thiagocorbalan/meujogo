import type { MatchEvent } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import { CommandRefused, type GatewayCommand } from "../application/match-gateway"
import { exampleMatch, idOf, PLAYERS } from "../application/testing/example"
import { failureReason } from "../../courts/save-failure"
import { ApiError } from "../../../lib/api-client"
import { reasonOf } from "./failure-notice"
import { toAppError } from "./match-errors"
import type { LineupIntent } from "../application/command-of"
import { exampleSquad, OUTSIDE } from "../application/testing/squad"
import { eventText, failureText, lineupNoticeOf, questionAbout, rejectedText, scorersOf, settledText, undoneText } from "./match-texts"

const GOAL_ID = idOf(50)
const { ANA } = PLAYERS

test.each<[string, GatewayCommand, string]>([
  [
    "the goal",
    { type: "goal", clientEventId: GOAL_ID, playedS: 60, seenPauses: [], playerId: ANA, isPenalty: false },
    `Gol de ${ANA} não foi registrado. Esse lance já foi mexido em outro aparelho.`,
  ],
  ["the end that waited for it", { type: "finish" }, "A partida 1 não foi encerrada. Esse lance já foi mexido em outro aparelho."],
])("of an event that was already voided, %s says why without saying who", (_, command, text) => {
  const match = exampleMatch({ voidedEventIds: [GOAL_ID] })
  const reason = failureReason(toAppError(new CommandRefused("voided_event")))

  expect(failureText(match, { command }, reason)).toBe(text)
})

test.each<[string, string]>([
  ["too_many_pauses", "Essa partida já teve pausas demais."],
  ["too_many_events", "Essa partida já teve lances demais."],
  ["session_closed", "A sessão já foi encerrada."],
  ["invalid_match_request", "O servidor não aceitou."],
  ["something_new", "O servidor não aceitou."],
  ["constructor", "O servidor não aceitou."],
])("a refusal that only left its code (%s) is never told as a lack of connection", (code, text) => {
  expect(failureReason(toAppError(new CommandRefused(code)))).toBe(text)
})

describe("a time that the server does not take", () => {
  const goal: GatewayCommand = { type: "goal", clientEventId: GOAL_ID, playedS: 9000, seenPauses: [], playerId: ANA, isPenalty: false }
  const reasonFor = (...fields: string[]) => {
    const details = { fields: Object.fromEntries(fields.map((field) => [field, ["Segundo inválido."]])) }
    const answer = new ApiError(400, "validation_failed", "Confira os campos e tente de novo.", details)
    return reasonOf({ command: goal, error: new CommandRefused("validation_failed", "", answer) })
  }

  test.each(["playedS", "pausedForS", "match.playedS"])("in %s says that it had changed", (field) => {
    expect(failureText(exampleMatch(), { command: goal }, reasonFor(field))).toBe(
      `Gol de ${ANA} não foi registrado. O tempo da partida já tinha mudado.`
    )
  })

  test("says it for several too", () => {
    expect(rejectedText(null, [goal, goal], reasonFor("playedS"))).toBe("2 lances não entraram: o tempo da partida já tinha mudado.")
  })

  test("says nothing of the time when it is another field", () => {
    expect(reasonFor("playerId")).toBe("Confira os campos e tente de novo.")
  })
})

test("a match that may have gone on from here is not told as brought back by somebody else", () => {
  expect(settledText({ status: "in_progress", advancingTeamId: null }, true)).toBe("A partida já voltou.")
})

describe("who changes on the field", () => {
  const { GIL, KIM } = OUTSIDE
  const base = exampleMatch()
  const match = { ...base, people: [...base.people, ...exampleSquad().players] }
  const { a } = match.teams
  const recorded = { id: GOAL_ID, minuteS: 60, teamId: a.id, playerId: ANA, recordedByMe: true }
  const change = { ...recorded, type: "substitution", relatedPlayerId: GIL, reason: "fatigue", isTemporary: true } as const
  const inGoal: Extract<MatchEvent, { type: "goalkeeper_change" }> = {
    ...recorded,
    type: "goalkeeper_change",
    slot: { side: "a" },
    playerId: KIM,
    relatedPlayerId: null,
    replacementPlayerId: null,
    isBetweenMatches: false,
  }

  test.each<[MatchEvent, string]>([
    [change, `Sai ${ANA}, entra ${GIL} · cansaço`],
    [{ ...change, reason: "rotation" }, `Sai ${ANA}, entra ${GIL} · rodízio`],
    [{ ...change, reason: "none" }, `Sai ${ANA}, entra ${GIL}`],
    [{ ...recorded, type: "injury", relatedPlayerId: null }, `${ANA} se machucou`],
    [{ ...recorded, type: "injury", relatedPlayerId: GIL }, `${ANA} se machucou · entra ${GIL}`],
    [inGoal, `${KIM} no gol do lado esquerdo`],
    [{ ...inGoal, slot: { teamId: a.id } }, `${KIM} no gol do Time Amarelo`],
  ])("is in the timeline: %#", (event, text) => {
    expect(eventText(match, event)).toBe(text)
  })

  test.each<[LineupIntent, string]>([
    [
      { type: "substitution", outPlayerId: ANA, inPlayerId: GIL, reason: "none", isTemporary: false },
      `${GIL} entrou no lugar de ${ANA}.`,
    ],
    [{ type: "injury", outPlayerId: ANA, inPlayerId: GIL }, `${GIL} entrou no lugar de ${ANA}.`],
    [{ type: "injury", outPlayerId: ANA }, `${ANA} se machucou.`],
    [{ type: "goalkeeper_change", slot: { side: "b" }, inPlayerId: KIM }, `${KIM} no gol do lado direito.`],
  ])("is told right after it: %#", (intent, text) => {
    expect(lineupNoticeOf(match, intent)).toBe(text)
  })

  test("is undone in its own gender", () => {
    expect(questionAbout("Desfazer", match, change)).toBe(`Desfazer a troca de ${ANA}?`)
    expect(undoneText(change, ANA)).toBe(`Troca de ${ANA} desfeita.`)
    expect(undoneText(inGoal, KIM)).toBe("Troca de goleiro desfeita.")
  })

  test("not undone, says what stays and why", () => {
    const hurt = { ...recorded, type: "injury", relatedPlayerId: null } as const
    const command: GatewayCommand = { type: "undo", targetId: GOAL_ID }
    const reason = failureReason(toAppError(new CommandRefused("not_last_event")))

    expect(failureText({ ...match, events: [hurt] }, { command }, reason)).toBe(
      `Lesão de ${ANA} não foi desfeita. Esse não é mais o seu último lance.`
    )
  })

  test("failed, names who did not get into the match", () => {
    const squad = exampleSquad()
    const command: GatewayCommand = {
      type: "substitution",
      clientEventId: GOAL_ID,
      playedS: 60,
      seenPauses: [],
      outPlayerId: ANA,
      inPlayerId: GIL,
      reason: "none",
      isTemporary: true,
      squad: { goalkeeperMode: "fixed", reservedGoalkeeperIds: [], players: [] },
    }
    expect(failureText(base, { command, squad }, "Sem conexão.")).toBe(
      `Troca de ${ANA} por ${GIL} não foi registrada. Sem conexão.`
    )
  })
})

describe("who scored", () => {
  const match = exampleMatch()
  const { a, b } = match.teams
  let number = 60
  const goal = (playerId: string, minuteS: number | null, fields: Partial<Extract<MatchEvent, { type: "goal" }>> = {}): MatchEvent => ({
    type: "goal",
    id: idOf((number += 1)),
    minuteS,
    teamId: a.id,
    playerId,
    recordedByMe: true,
    isPenalty: false,
    relatedPlayerId: null,
    ...fields,
  })
  const [first, second] = a.players as [(typeof a.players)[number], (typeof a.players)[number]]

  test("is there once, in the order of the first goal, with every goal", () => {
    const events = [goal(second.id, null), goal(first.id, 250), goal(second.id, 61), goal(second.id, 400, { isPenalty: true })]

    expect(scorersOf({ ...match, events }, a)).toMatchObject([
      { id: second.id, goals: [{ minute: "2'" }, { minute: "7'", mark: "pen" }, { minute: undefined }] },
      { id: first.id, goals: [{ minute: "5'" }] },
    ])
  })

  test("is not who scored against, nor who is of the other team", () => {
    const against: MatchEvent = { id: idOf(50), type: "own_goal", minuteS: 10, teamId: a.id, playerId: first.id, recordedByMe: true, relatedPlayerId: null }
    const events = [against, goal(b.players[0]!.id, 20, { teamId: b.id })]

    expect(scorersOf({ ...match, events }, a)).toEqual([])
  })

  test("with the name of another one, is still somebody else", () => {
    const people = match.people.map((player) => ({ ...player, name: "Guga", nickname: null }))
    const scorers = scorersOf({ ...match, people, events: [goal(first.id, 10), goal(second.id, 20)] }, a)

    expect(scorers.map(({ id, name }) => [id, name])).toEqual([[first.id, "Guga"], [second.id, "Guga"]])
  })
})
