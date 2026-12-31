import { expect, test } from "vitest"
import { CommandRefused, type GatewayCommand } from "../application/match-gateway"
import { exampleMatch, idOf, PLAYERS } from "../application/testing/example"
import { failureReason } from "../../courts/save-failure"
import { toAppError } from "./match-errors"
import { failureText, settledText } from "./match-texts"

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

  expect(failureText(match, { command, mayBeWritten: false }, reason)).toBe(text)
})

test("a match that may have gone on from here is not told as brought back by somebody else", () => {
  expect(settledText({ status: "in_progress", advancingTeamId: null }, true)).toBe("A partida já voltou.")
})
