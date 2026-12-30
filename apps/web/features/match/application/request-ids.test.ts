import { expect, test } from "vitest"
import { createRequestIds } from "./request-ids"
import { exampleMatch, idOf } from "./testing/example"

const SEEN = exampleMatch()
const LATE = "late goal"

function idsFrom(first: number) {
  let created = first
  return createRequestIds(() => idOf(created++))
}

test("the same request keeps its identity until it is settled, and another one has its own", () => {
  const ids = idsFrom(1)

  expect(ids.next(LATE, { playerId: "ana" }, SEEN)).toEqual({ id: idOf(1), isRepeated: false, earlierIds: [] })
  expect(ids.next(LATE, { playerId: "ana" }, SEEN)).toEqual({ id: idOf(1), isRepeated: true, earlierIds: [] })
  expect(ids.next("event 9", { playerId: "ana" }, SEEN)).toEqual({ id: idOf(2), isRepeated: false, earlierIds: [] })
  ids.settle(LATE)
  expect(ids.next(LATE, { playerId: "ana" }, SEEN)).toMatchObject({ id: idOf(3), isRepeated: false })
})

test("tells which earlier requests may have been written", () => {
  const ids = idsFrom(1)
  ids.next(LATE, { playerId: "ana" }, SEEN)

  expect(ids.next(LATE, { playerId: "bia" }, SEEN)).toEqual({ id: idOf(2), isRepeated: false, earlierIds: [idOf(1)] })
})

test("one that was refused leaves nothing behind, unless an earlier try of it got no answer", () => {
  const ids = idsFrom(1)
  ids.forget(LATE, ids.next(LATE, { playerId: "ana" }, SEEN))
  expect(ids.next(LATE, { playerId: "ana" }, SEEN)).toEqual({ id: idOf(2), isRepeated: false, earlierIds: [] })

  ids.forget(LATE, ids.next(LATE, { playerId: "ana" }, SEEN))
  expect(ids.next(LATE, { playerId: "bia" }, SEEN)).toMatchObject({ earlierIds: [idOf(2)] })
})

test("one that the person already sees in the match is not lent to an equal one", () => {
  const ids = idsFrom(1)
  ids.next(LATE, { playerId: "ana" }, SEEN)

  expect(ids.next(LATE, { playerId: "ana" }, { events: [], voidedEventIds: [idOf(1)] })).toEqual({
    id: idOf(2),
    isRepeated: false,
    earlierIds: [],
  })
})
