import type { MatchEvent } from "@meujogo/shared"
import { expect, test } from "vitest"
import { canCompleteAssist, type AssistOffer } from "./can-complete-assist"
import { exampleMatch, idOf, PLAYERS } from "./testing/example"
import { momentOf } from "./testing/device"

const match = exampleMatch()
const { a, b } = match.teams
const goal: Extract<MatchEvent, { type: "goal" }> = {
  id: idOf(1),
  type: "goal",
  minuteS: 30,
  teamId: a.id,
  playerId: PLAYERS.ANA,
  isPenalty: false,
  relatedPlayerId: null,
  recordedByMe: true,
}
const ADMIN = { isAdmin: true, isOperator: true }
const MODERATOR = { isAdmin: false, isOperator: true }
const PLAYER = { isAdmin: false, isOperator: false }
const offer: AssistOffer = { match, moment: momentOf(60_000), assistsEnabled: true, sessionStatus: "in_progress", reader: ADMIN }
const finished = { ...match, status: "finished" as const }
const ofOthers = { ...goal, recordedByMe: false }

test.each<[string, boolean, MatchEvent, Partial<AssistOffer>]>([
  ["the admin, in a goal of somebody else", true, ofOthers, {}],
  ["the admin, with the match over", true, goal, { match: finished }],
  ["the admin, with the session over", false, goal, { sessionStatus: "closed" }],
  ["the moderator who recorded it", true, goal, { reader: MODERATOR }],
  ["the moderator, in a goal of somebody else", false, ofOthers, { reader: MODERATOR }],
  ["the moderator, with the match over", false, goal, { reader: MODERATOR, match: finished }],
  ["the player", false, goal, { reader: PLAYER }],
  ["anybody, in a group without assists", false, goal, { assistsEnabled: false }],
  ["anybody, before the rules are known", false, goal, { assistsEnabled: undefined }],
  ["anybody, in a penalty", false, { ...goal, isPenalty: true }, {}],
  ["anybody, in a goal that has one", false, { ...goal, relatedPlayerId: PLAYERS.BIA }, {}],
  [
    "anybody, without a teammate on the field",
    false,
    goal,
    { match: exampleMatch({ teams: { a: { ...a, players: a.players.filter(({ id }) => id === PLAYERS.ANA) }, b } }) },
  ],
])("%s: %s", (_, expected, event, fields) => {
  expect(canCompleteAssist(event, { ...offer, ...fields })).toBe(expected)
})
