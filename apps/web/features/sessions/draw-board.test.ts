import { describe, expect, test } from "vitest"
import { boardOfPreview, hasSamePlaces, movePlayer } from "./draw-board"
import { identityOf, previewOf } from "./test-support"

const [ana, bia, caio, duda, enzo] = ["Ana", "Bia", "Caio", "Duda", "Enzo"].map((name) => identityOf(name)) as [
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
  ReturnType<typeof identityOf>,
]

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
