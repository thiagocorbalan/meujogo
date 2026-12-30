import type { SessionConfig } from "@meujogo/shared"
import { describe, expect, test } from "vitest"
import { boardOfPreview, canBeSaved, hasSamePlaces, movePlayer, savedBoard } from "./draw-board"
import { identityOf, previewOf, sessionOf, sessionTeamsOf } from "./test-support"

const [ana, bia, caio, duda, enzo] = ["Ana", "Bia", "Caio", "Duda", "Enzo"].map((name) => identityOf(name)) as [
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
]

const configOf = (leftoverPolicy: SessionConfig["leftoverPolicy"], fieldPlayersPerTeam = 2): SessionConfig => ({
  ...sessionOf().config,
  leftoverPolicy,
  fieldPlayersPerTeam,
})
const gameOf = (config: SessionConfig, teams = sessionOf().teams) => sessionOf({ config, teams })
const board = boardOfPreview(previewOf([[ana, bia], [caio, duda]], { queue: [enzo] }))
const namesOf = ({ teams, queue }: typeof board) => [...teams.map(({ players }) => players), queue].map((players) => players.map(({ name }) => name))

describe("moving a player", () => {
  test("to another team, at its end", () => {
    expect(namesOf(movePlayer(board, ana.id, 1))).toEqual([["Bia"], ["Caio", "Duda", "Ana"], ["Enzo"]])
  })

  test("to the queue, at its end", () => {
    expect(namesOf(movePlayer(board, caio.id, "queue"))).toEqual([["Ana", "Bia"], ["Duda"], ["Enzo", "Caio"]])
  })

  test("from the queue to a team", () => {
    expect(namesOf(movePlayer(board, enzo.id, 0))).toEqual([["Ana", "Bia", "Enzo"], ["Caio", "Duda"], []])
  })
})

describe("whether two boards have everybody in the same place", () => {
  test("whatever the order inside a team", () => {
    const other = boardOfPreview(previewOf([[bia, ana], [caio, duda]], { queue: [enzo] }))

    expect(hasSamePlaces(board, other)).toBe(true)
  })

  test("not after somebody moved, nor with the queue in another order", () => {
    const [queued, turned] = [[duda, enzo], [enzo, duda]].map((queue) => boardOfPreview(previewOf([[ana, bia], [caio]], { queue })))

    expect(hasSamePlaces(board, movePlayer(board, ana.id, 1))).toBe(false)
    expect(hasSamePlaces(queued!, turned!)).toBe(false)
  })
})

describe("RN-042: the sizes that can be saved", () => {
  const game = gameOf(configOf("substitution_only"))

  test("every team complete", () => {
    expect(canBeSaved(board, game)).toBe(true)
    expect(canBeSaved(movePlayer(board, ana.id, 1), game)).toBe(false)
    expect(canBeSaved(movePlayer(board, ana.id, "queue"), game)).toBe(false)
  })

  test("not before the API read the teams", () => {
    const saved = sessionOf({ ...game, teams: sessionTeamsOf([ana, bia], [caio, duda]) })

    expect(canBeSaved(savedBoard(saved), saved)).toBe(false)
  })

  test("or the sizes that are saved, in any order, when a team lost somebody", () => {
    const short = gameOf(game.config, sessionTeamsOf([ana, bia], [caio]))
    const opened = boardOfPreview(previewOf([[ana, bia], [caio]], { queue: [enzo] }))

    expect(canBeSaved(opened, short)).toBe(true)
    expect(canBeSaved(movePlayer(opened, ana.id, 1), short)).toBe(true)
    expect(canBeSaved(movePlayer(opened, enzo.id, 1), short)).toBe(true)
    expect(canBeSaved(movePlayer(opened, caio.id, "queue"), short)).toBe(false)
    expect(canBeSaved(opened, game)).toBe(false)
  })
})

describe("RN-095: distributing the leftovers", () => {
  const distribute = gameOf(configOf("distribute"))
  const uneven = boardOfPreview(previewOf([[ana, bia, enzo], [caio, duda]]))

  test("takes one player more in a team", () => {
    expect(canBeSaved(uneven, distribute)).toBe(true)
    expect(canBeSaved(uneven, gameOf(configOf("substitution_only")))).toBe(false)
  })

  test("takes neither a difference of two nor a team below the minimum", () => {
    expect(canBeSaved(movePlayer(uneven, caio.id, 0), distribute)).toBe(false)
    expect(canBeSaved(uneven, gameOf(configOf("distribute", 3)))).toBe(false)
  })

  test("takes no queue longer than it was, whoever is in it", () => {
    expect(canBeSaved(board, distribute)).toBe(true)
    expect(canBeSaved(movePlayer(uneven, enzo.id, "queue"), distribute)).toBe(false)
    const traded = movePlayer(movePlayer(board, ana.id, "queue"), enzo.id, 0)
    expect(canBeSaved(traded, distribute)).toBe(true)
  })
})
