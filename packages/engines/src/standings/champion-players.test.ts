import { describe, expect, it } from "vitest"
import { championPlayers } from "./champion-players.ts"
import { played } from "./testing/night.ts"

const LATE = 300

describe("championPlayers", () => {
  it("RN-103: lists once who played for the champion in at least one match", () => {
    const participations = [
      ...played("m1", "A", "yx"),
      ...played("m1", "B", "z"),
      ...played("m2", "A", "xw"),
    ]

    expect(championPlayers({ championIds: ["A"], participations })).toEqual([
      "w",
      "x",
      "y",
    ])
  })

  it("RN-103: includes who left and who came in during the match", () => {
    const participations = [
      { ...played("m1", "A", "x")[0], leftAtS: LATE },
      ...played("m1", "A", "y", LATE),
    ]

    expect(championPlayers({ championIds: ["A"], participations })).toEqual([
      "x",
      "y",
    ])
  })

  it("RN-103: includes the goalkeeper, even a guest from another team", () => {
    const participations = [
      { ...played("m1", "A", "g")[0], role: "goalkeeper" },
      ...played("m2", "B", "g"),
    ]

    expect(championPlayers({ championIds: ["A"], participations })).toEqual([
      "g",
    ])
  })

  it("RN-103: includes who came in for the champion after leaving the opponent", () => {
    const participations = [
      ...played("m1", "B", "x"),
      ...played("m1", "A", "x", LATE),
    ]

    expect(championPlayers({ championIds: ["A"], participations })).toEqual([
      "x",
    ])
  })

  it("RN-102 RN-103: co-champions bring the players of each one", () => {
    const participations = [
      ...played("m1", "C", "z"),
      ...played("m1", "B", "y"),
      ...played("m2", "A", "x"),
    ]

    expect(
      championPlayers({ championIds: ["A", "B"], participations })
    ).toEqual(["x", "y"])
  })

  it("RN-102: without a champion there is nobody", () => {
    expect(championPlayers({ championIds: [], participations: [] })).toEqual([])
  })

  it("RN-103: the order of the data changes nothing", () => {
    const participations = [
      ...played("m1", "A", "xyz"),
      ...played("m2", "B", "wv"),
    ]

    expect(
      championPlayers({
        championIds: ["B", "A"],
        participations: participations.toReversed(),
      })
    ).toEqual(championPlayers({ championIds: ["A", "B"], participations }))
  })
})
