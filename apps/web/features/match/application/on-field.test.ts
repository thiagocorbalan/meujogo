import { describe, expect, test } from "vitest"
import { assistantsOf, hasGoalkeeperAgainst, matchAt, matchAtNew, playingIdsOf } from "./on-field"
import { exampleMatch, idOf, instant, PLAYERS } from "./testing/example"
import { momentOf } from "./testing/device"

const { KEEPER_A, ANA, BIA, CAIO } = PLAYERS
const match = exampleMatch()
const { a, b } = match.teams

test("whoever scored has the rest of the team to give the pass", () => {
  const ids = assistantsOf(match, { teamId: a.id, playerId: ANA }).map(({ id }) => id)

  expect(ids).toEqual(a.players.map(({ id }) => id).filter((id) => id !== ANA))
  expect(ids).toContain(KEEPER_A)
})

test("the goalkeeper that counts is the one of the other team", () => {
  const withoutKeeper = { ...a, players: a.players.filter(({ role }) => role !== "goalkeeper") }
  expect(hasGoalkeeperAgainst(match, CAIO)).toBe(true)

  expect(hasGoalkeeperAgainst({ teams: { a: withoutKeeper, b } }, CAIO)).toBe(false)
  expect(hasGoalkeeperAgainst({ teams: { a: withoutKeeper, b } }, ANA)).toBe(true)
})

test.each([
  ["is played", exampleMatch(), true],
  ["can still go on after a draw", exampleMatch({ status: "awaiting_tiebreak", canReopen: true }), true],
  ["was already over when a correction left a draw", exampleMatch({ status: "awaiting_tiebreak" }), false],
  ["is over", exampleMatch({ status: "finished" }), false],
])("a match that %s, holding its players or not", (_, shown, isHeld) => {
  expect(playingIdsOf(shown)).toEqual(isHeld ? [...a.players, ...b.players].map(({ id }) => id) : [])
})

describe("with a pause of second 30 that arrived after a change of second 119", () => {
  const DAVI = idOf(40)
  const paused = (resumedAt: string | null) => {
    const { participations, people } = match
    const [bia] = people.filter(({ id }) => id === BIA)
    return exampleMatch({
      people: [...people, { ...bia!, id: DAVI, name: "Davi" }],
      participations: [
        ...participations.map((stay) => (stay.playerId === BIA ? { ...stay, leftAtS: 119 } : stay)),
        { ...participations.find(({ playerId }) => playerId === BIA)!, playerId: DAVI, enteredAtS: 119, leftAtS: null },
      ],
      pauses: [{ clientEventId: idOf(41), pausedAt: instant(30), resumedAt }],
    })
  }
  const lineOf = ({ teams }: Pick<typeof match, "teams">) =>
    teams.a.players.filter(({ role }) => role === "outfield").map(({ id }) => id)

  test("a goal of before it can be of who left and of who came in", () => {
    expect(lineOf(matchAt(paused(null), 30, momentOf(125_000)))).toEqual([ANA, BIA, DAVI])
  })

  test("a new one cannot be of who had left by then, unless nobody knows the minute", () => {
    const match = paused(instant(120))

    expect(lineOf(matchAtNew(match, 33, momentOf(125_000)))).toEqual([ANA, DAVI])
    expect(lineOf(matchAtNew(match, null, momentOf(125_000)))).toEqual([ANA, BIA, DAVI])
  })
})

describe("with somebody who left at 60, came back at 80, left again at 100 and is back since 120", () => {
  const { participations } = match
  const before = participations.find(({ playerId }) => playerId === BIA)!
  const returned = exampleMatch({
    participations: [
      ...participations.filter(({ playerId }) => playerId !== BIA),
      { ...before, leftAtS: 60 },
      { ...before, enteredAtS: 80, leftAtS: 100 },
      { ...before, enteredAtS: 120 },
    ],
  })

  test.each([
    [30, true],
    [70, false],
    [90, true],
    [110, false],
    [130, true],
    [null, true],
  ])("in second %s: there to score or to assist, before or in a new goal, is %s", (minuteS, isThere) => {
    for (const then of [matchAt(returned, minuteS, momentOf(140_000)), matchAtNew(returned, minuteS, momentOf(140_000))]) {
      const scorers = then.teams.a.players.map(({ id }) => id)
      const assistants = assistantsOf(then, { teamId: a.id, playerId: ANA }).map(({ id }) => id)
      expect(scorers).toEqual(isThere ? [KEEPER_A, ANA, BIA] : [KEEPER_A, ANA])
      expect(assistants).toEqual(isThere ? [KEEPER_A, BIA] : [KEEPER_A])
    }
  })
})
