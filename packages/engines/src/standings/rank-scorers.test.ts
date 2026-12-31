import { describe, expect, it } from "vitest"
import { seededRandom } from "../draw/seeded-random.ts"
import { rankScorers } from "./rank-scorers.ts"
import type { RankScorersInput, ScorerGoal } from "./rank-scorers.ts"
import { played, score } from "./testing/night.ts"

/** One letter for each goal: `goalsBy("xxy")`. */
function goalsBy(
  playerIds: string,
  { isOwnGoal = false, isVoided = false } = {}
): ScorerGoal[] {
  return [...playerIds].map((playerId) => ({ playerId, isOwnGoal, isVoided }))
}

/** `1x 2g 3m 1w`: position and player, goals, matches and wins. */
function ranking(input: RankScorersInput): string[] {
  return rankScorers(input).map(
    ({ position, playerId, goals, matches, wins }) =>
      `${String(position)}${playerId} ${String(goals)}g ${String(matches)}m ${String(wins)}w`
  )
}

const MATCH_1 = { id: "m1", ...score("AB", "2-1") }
const MATCH_2 = { id: "m2", ...score("AB", "1-1") }
const MATCH_3 = { id: "m3", ...score("BA", "3-0") }

describe("rankScorers", () => {
  it("RN-104: more goals come first, and who did not score is out", () => {
    expect(
      ranking({
        matches: [MATCH_1],
        participations: [...played("m1", "A", "xz"), ...played("m1", "B", "y")],
        goals: goalsBy("yxx"),
      })
    ).toEqual(["1x 2g 1m 1w", "2y 1g 1m 0w"])
  })

  it("RN-104 CALC-08: a penalty counts as a goal", () => {
    const penalty = { ...goalsBy("x")[0], isPenalty: true }

    expect(
      ranking({
        matches: [MATCH_1],
        participations: played("m1", "A", "x"),
        goals: [penalty, ...goalsBy("x")],
      })
    ).toEqual(["1x 2g 1m 1w"])
  })

  it("RN-066 RN-104: an own goal counts for nobody", () => {
    expect(
      ranking({
        matches: [MATCH_1],
        participations: played("m1", "A", "xy"),
        goals: [...goalsBy("x"), ...goalsBy("xyy", { isOwnGoal: true })],
      })
    ).toEqual(["1x 1g 1m 1w"])
  })

  it("RN-068 CALC-08: a voided goal does not count, even from who lost the participation", () => {
    expect(
      ranking({
        matches: [MATCH_1],
        participations: played("m1", "A", "xy"),
        goals: [...goalsBy("x"), ...goalsBy("xyyz", { isVoided: true })],
      })
    ).toEqual(["1x 1g 1m 1w"])
  })

  it("RN-104: with equal goals, fewer matches come first, even with fewer wins", () => {
    expect(
      ranking({
        matches: [MATCH_1, MATCH_2],
        participations: [
          ...played("m1", "A", "x"),
          ...played("m2", "A", "x"),
          ...played("m2", "B", "y"),
        ],
        goals: goalsBy("xy"),
      })
    ).toEqual(["1y 1g 1m 0w", "2x 1g 2m 1w"])
  })

  it("RN-104: with equal matches, more wins come first", () => {
    expect(
      ranking({
        matches: [MATCH_1],
        participations: [...played("m1", "B", "x"), ...played("m1", "A", "y")],
        goals: goalsBy("xy"),
      })
    ).toEqual(["1y 1g 1m 1w", "2x 1g 1m 0w"])
  })

  it("RN-104: equal in everything share the position, and the next one skips", () => {
    expect(
      ranking({
        matches: [MATCH_1],
        participations: [...played("m1", "A", "zx"), ...played("m1", "B", "y")],
        goals: goalsBy("zyx"),
      })
    ).toEqual(["1x 1g 1m 1w", "1z 1g 1m 1w", "3y 1g 1m 0w"])
  })

  it("RN-121: who left and came back has one match and one win", () => {
    expect(
      ranking({
        matches: [MATCH_1],
        participations: [
          ...played("m1", "A", "x"),
          ...played("m1", "A", "x", 300),
        ],
        goals: goalsBy("x"),
      })
    ).toEqual(["1x 1g 1m 1w"])
  })

  it("RN-080 RN-121: who played for both teams takes the result of the first one", () => {
    const participations = [
      ...played("m1", "B", "x", 300),
      ...played("m1", "A", "x"),
      ...played("m1", "A", "y", 300),
      ...played("m1", "B", "y"),
    ]

    expect(
      ranking({ matches: [MATCH_1], participations, goals: goalsBy("xy") })
    ).toEqual(["1x 1g 1m 1w", "2y 1g 1m 0w"])
  })

  it("RN-104: a win counts on either side of the field, and a draw does not", () => {
    expect(
      ranking({
        matches: [MATCH_1, MATCH_2, MATCH_3],
        participations: [
          ...played("m1", "A", "x"),
          ...played("m2", "A", "x"),
          ...played("m3", "B", "x"),
        ],
        goals: goalsBy("x"),
      })
    ).toEqual(["1x 1g 3m 2w"])
  })

  it("RN-104: a session without goals has no scorer", () => {
    expect(
      rankScorers({
        matches: [{ id: "m1", ...score("AB", "0-0") }],
        participations: played("m1", "A", "x"),
        goals: [],
      })
    ).toEqual([])
    expect(rankScorers({ matches: [], participations: [], goals: [] })).toEqual(
      []
    )
  })

  it("RN-104: the order of the data changes nothing, but for the stays of each player", () => {
    const random = seededRandom(104)
    const players = [..."pqrstu"]
    const matches = [MATCH_1, MATCH_2, MATCH_3]
    for (let night = 0; night < 300; night++) {
      // Entries at the same second for both teams are part of the draw.
      const participations = matches.flatMap(({ id }) =>
        players.flatMap((playerId) => [
          ...played(id, "AB"[random.below(2)], playerId, random.below(2)),
          ...played(id, "AB"[random.below(2)], playerId, random.below(2)),
        ])
      )
      const goals = Array.from({ length: random.below(9) }, () => ({
        playerId: players[random.below(players.length)],
        isOwnGoal: random.below(4) === 0,
        isVoided: random.below(4) === 0,
      }))

      expect(
        rankScorers({
          matches: random.shuffle(matches),
          participations: random
            .shuffle(players)
            .flatMap((id) =>
              participations.filter(({ playerId }) => playerId === id)
            ),
          goals: random.shuffle(goals),
        })
      ).toEqual(rankScorers({ matches, participations, goals }))
    }
  })

  const VALID = {
    matches: [MATCH_1],
    participations: played("m1", "A", "x"),
    goals: goalsBy("x"),
  }

  it.each<[string, Partial<RankScorersInput>]>([
    ["a repeated match", { matches: [MATCH_1, MATCH_1] }],
    ["negative goals", { matches: [{ ...MATCH_1, goalsA: -1 }] }],
    ["a team against itself", { matches: [{ ...MATCH_1, teamBId: "A" }] }],
    ["an unknown match", { participations: played("m9", "A", "x") }],
    ["a team out of the match", { participations: played("m1", "C", "x") }],
    ["a negative entry", { participations: played("m1", "A", "x", -1) }],
    ["a scorer who did not play", { goals: goalsBy("z") }],
  ])("rejects %s", (_, malformed) => {
    expect(() => rankScorers({ ...VALID, ...malformed })).toThrow(RangeError)
  })
})
