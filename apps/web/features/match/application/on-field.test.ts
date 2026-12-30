import { expect, test } from "vitest"
import { assistantsOf, hasGoalkeeperAgainst } from "./on-field"
import { exampleMatch, PLAYERS } from "./testing/example"

const { KEEPER_A, ANA, CAIO } = PLAYERS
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
